package co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.*;
import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.AppointmentRepository;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.mappers.AppointmentMapper;
import co.edu.unicauca.piedrazul.backend.appointment.infrastructure.persistence.entity.AppointmentEntity;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Order;
import jakarta.transaction.Transactional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import co.edu.unicauca.piedrazul.backend.appointment.domain.model.statistics.DoctorDailyCount;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.statistics.MonthlyGroupCount;
import co.edu.unicauca.piedrazul.backend.appointment.domain.model.statistics.MonthlyStateCount;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public class AppointmentRepositoryImpl implements AppointmentRepository {

    /** Propiedad única de la entidad: último criterio de orden para que la paginación sea estable. */
    private static final String ID_PROPERTY = "idAppointment";

    /** Espacios de nombres de los bloqueos advisory de agendamiento (ver docs de concurrencia). */
    static final String DOCTOR_LOCK_NAMESPACE = "piedrazul:appointment:doctor:";
    static final String PATIENT_LOCK_NAMESPACE = "piedrazul:appointment:patient:";

    private final AppointmentJpaRepository jpaRepository;
    private final AppointmentMapper mapper;

    public AppointmentRepositoryImpl(AppointmentJpaRepository jpaRepository, AppointmentMapper mapper) {
        this.jpaRepository = jpaRepository;
        this.mapper = mapper;
    }

    @Transactional
    @Override
    public Appointment save(Appointment appointment) {
        return mapper.toDomain(jpaRepository.save(mapper.toEntity(appointment)));
    }

    @Override
    public boolean existsByIdAndState(UUID appointmentId, AppointmentState state) {
        return jpaRepository.existsByIdAppointmentAndAppointmentState(appointmentId, state);
    }

    @Override
    public long countByDateAndState(LocalDate date,  AppointmentState state) {
        return jpaRepository.countByDateAndAppointmentState(date, state);
    }

    @Override
    public List<Appointment> findByPatientId(UUID idPatient) {
        return jpaRepository.findByIdPatient(idPatient).stream().map(mapper::toDomain).toList();
    }

    @Override
    public List<Appointment> findByDoctorIdAndDate(UUID idDoctor, LocalDate date) {
        return jpaRepository.findByIdDoctorAndDate(idDoctor, date).stream().map(mapper::toDomain).toList();
    }

    @Override
    public List<Appointment> findByDoctorIdAndDateAndState(UUID idDoctor, LocalDate date, String state) {
        return jpaRepository
                .findByIdDoctorAndDateAndAppointmentState(idDoctor, date, AppointmentState.valueOf(state))
                .stream()
                .map(mapper::toDomain)
                .toList();
    }

    @Override
    public List<Appointment> findByDoctorIdAndState(UUID idDoctor, String state){
        return jpaRepository
                .findByIdDoctorAndAppointmentState(idDoctor, AppointmentState.valueOf(state))
                .stream()
                .map(mapper::toDomain)
                .toList();
    }

    @Override
    public List<Appointment> findByPatientIdAndDate(UUID idPatient, LocalDate date) {
        return jpaRepository.findByIdPatientAndDate(idPatient, date).stream().map(mapper::toDomain).toList();
    }

    @Override
    public boolean existsByPatientIdAndStates(UUID idPatient, Collection<AppointmentState> states) {
        return jpaRepository.existsByIdPatientAndAppointmentStateIn(idPatient, states);
    }

    @Override
    public boolean existsByDoctorAndState(UUID idDoctor, AppointmentState state) {
        LocalDate localDate = LocalDate.now();
        return jpaRepository.existsByIdDoctorAndAppointmentStateAndDate(idDoctor, state, localDate);
    }

    @Override
    public Appointment findById(UUID appointmentId) {
        return jpaRepository.findById(appointmentId)
                .map(mapper::toDomain)
                .orElseThrow(() -> new IllegalArgumentException("Cita con ID: " + appointmentId + "no encontrada"));
    }

    @org.springframework.transaction.annotation.Transactional(
            propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    @Override
    public Appointment findByIdForUpdate(UUID appointmentId) {
        // Mismo mensaje (incluido el texto exacto) que findById: contrato HTTP 400 existente.
        return jpaRepository.findByIdForUpdate(appointmentId)
                .map(mapper::toDomain)
                .orElseThrow(() -> new IllegalArgumentException("Cita con ID: " + appointmentId + "no encontrada"));
    }

    @org.springframework.transaction.annotation.Transactional
    @Override
    public boolean markUnassistedIfScheduled(UUID appointmentId) {
        return jpaRepository.updateStateIfCurrent(
                appointmentId, AppointmentState.AGENDADA, AppointmentState.NO_ASISTIO) > 0;
    }

    @org.springframework.transaction.annotation.Transactional(
            propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    @Override
    public void lockDoctorSchedule(UUID idDoctor) {
        jpaRepository.acquireTransactionAdvisoryLock(DOCTOR_LOCK_NAMESPACE + idDoctor);
    }

    @org.springframework.transaction.annotation.Transactional(
            propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    @Override
    public void lockPatientSchedule(UUID idPatient) {
        jpaRepository.acquireTransactionAdvisoryLock(PATIENT_LOCK_NAMESPACE + idPatient);
    }

    @Override
    public UUID getPattientIdByAppointmentId(UUID appointmentId){
        return jpaRepository.findById(appointmentId).get().getIdPatient();
    }
  
    @Override
    public List<Appointment> findAllByDate(LocalDate date) { return jpaRepository.findByDate(date)
            .stream()
            .map(mapper::toDomain)
            .toList();
    }

    @Override
    public List<Appointment> findScheduledAppointmentsBefore(LocalDate date) {
        return jpaRepository.findByAppointmentStateAndDateBefore(AppointmentState.AGENDADA, date)
                .stream().map(mapper::toDomain)
                .toList();
    }

    @Override
    public PagedResult<Appointment> listBy(UUID idDoctor, UUID idPatient, LocalDate date, LocalDate dateTo, AppointmentState state, PageQuery pageQuery) {
        Specification<AppointmentEntity> spec = buildSpecification(idDoctor, idPatient, date, dateTo, state);

        Pageable pageable = PageRequest.of(pageQuery.page(), pageQuery.size(), buildDeterministicSort(pageQuery));

        Page<AppointmentEntity> entityPage = jpaRepository.findAll(spec, pageable);
        return toPagedResult(entityPage);
    }

    private Sort buildDeterministicSort(PageQuery pageQuery) {
        Sort.Direction direction = pageQuery.ascending() ? Sort.Direction.ASC : Sort.Direction.DESC;
        String sortBy = pageQuery.sortBy();
        Sort sort = Sort.by(direction, sortBy);

        // Desempates fijos (ASC); se omiten los que ya son el criterio principal para no repetir propiedades.
        for (String tieBreaker : List.of("date", "startTime", ID_PROPERTY)) {
            if (!tieBreaker.equals(sortBy)) {
                sort = sort.and(Sort.by(Sort.Direction.ASC, tieBreaker));
            }
        }
        return sort;
    }

    @Override
    public PagedResult<Appointment> ListDoctorDailyAgenda(UUID idDoctor, LocalDate date, PageQuery pageQuery) {
        Specification<AppointmentEntity> specification = buildSpecification(idDoctor, null, date, null, null)
                .and(byStatePriority());

        Pageable pageable = PageRequest.of(pageQuery.page(), pageQuery.size());

        Page<AppointmentEntity> entityPage = jpaRepository.findAll(specification, pageable);
        return toPagedResult(entityPage);
    }

    @Override
    public List<Appointment> findByDoctorAndDateBetween(
            UUID idDoctor,
            LocalDate dateStart,
            LocalDate dateEnd
    ) {
        return jpaRepository
                .findByIdDoctorAndDateBetween(idDoctor, dateStart, dateEnd)
                .stream()
                .map(mapper::toDomain)
                .toList();
    }

    private Specification<AppointmentEntity> buildSpecification(UUID idDoctor, UUID idPatient, LocalDate date, LocalDate dateTo, AppointmentState state) {
        List<Specification<AppointmentEntity>> specs = new ArrayList<>();

        if (idDoctor != null) {
            specs.add((root, query, cb) -> cb.equal(root.get("idDoctor"), idDoctor));
        }
        if (idPatient != null) {
            specs.add((root, query, cb) -> cb.equal(root.get("idPatient"), idPatient));
        }
        if (date != null) {
            specs.add((root, query, cb) -> cb.equal(root.get("date"), date));
        }
        if (dateTo != null) {
            specs.add((root, query, cb) -> cb.lessThanOrEqualTo(root.<LocalDate>get("date"), dateTo));
        }
        if (state != null) {
            specs.add((root, query, cb) -> cb.equal(root.get("appointmentState"), state));
        }

        return Specification.allOf(specs);
    }

    private Specification<AppointmentEntity> byStatePriority() {
        return (root, query, cb) -> {
            Expression<Integer> priority = cb.<Integer>selectCase()
                    .when(cb.equal(root.get("appointmentState"), AppointmentState.AGENDADA), 1)
                    .when(cb.equal(root.get("appointmentState"), AppointmentState.ATENDIDA), 2)
                    .when(cb.equal(root.get("appointmentState"), AppointmentState.NO_ASISTIO), 3)
                    .when(cb.equal(root.get("appointmentState"), AppointmentState.CANCELADA), 4)
                    .otherwise(5);

            query.orderBy(cb.asc(priority), cb.asc(root.get("startTime")), cb.asc(root.get(ID_PROPERTY)));
            return cb.conjunction();
        };
    }

    private PagedResult<Appointment> toPagedResult(Page<AppointmentEntity> entityPage) {
        return new PagedResult<>(
                entityPage.getContent().stream().map(mapper::toDomain).toList(),
                entityPage.getNumber(), entityPage.getSize(), entityPage.getTotalElements(), entityPage.getTotalPages()
        );
    }

    @Override
    public List<MonthlyGroupCount> countByMonthAndDoctor(int year, Collection<AppointmentState> states) {
        return jpaRepository.countByMonthAndDoctor(startOf(year), startOf(year + 1), states).stream()
                .map(v -> new MonthlyGroupCount(v.getMonthNumber() - 1, String.valueOf(v.getGroupKey()), v.getTotal()))
                .toList();
    }

    @Override
    public List<MonthlyGroupCount> countByMonthAndSpecialty(int year, Collection<AppointmentState> states) {
        return jpaRepository.countByMonthAndSpecialty(startOf(year), startOf(year + 1), states).stream()
                .map(v -> new MonthlyGroupCount(v.getMonthNumber() - 1, String.valueOf(v.getGroupKey()), v.getTotal()))
                .toList();
    }

    @Override
    public List<MonthlyStateCount> countByMonthAndState(int year) {
        return jpaRepository.countByMonthAndState(startOf(year), startOf(year + 1)).stream()
                .map(v -> new MonthlyStateCount(v.getMonthNumber() - 1, v.getState(), v.getTotal()))
                .toList();
    }

    @Override
    public List<DoctorDailyCount> countByDateGroupedByDoctorExcludingState(LocalDate date, AppointmentState excludedState) {
        return jpaRepository.countByDateGroupedByDoctorExcludingState(date, excludedState).stream()
                .map(v -> new DoctorDailyCount(v.getDoctorId(), v.getTotal()))
                .toList();
    }

    @Override
    public Map<AppointmentState, Long> countByDoctorAndDateGroupedByState(UUID idDoctor, LocalDate date) {
        Map<AppointmentState, Long> counts = new EnumMap<>(AppointmentState.class);
        jpaRepository.countByDoctorAndDateGroupedByState(idDoctor, date)
                .forEach(v -> counts.put(v.getState(), v.getTotal()));
        return counts;
    }

    private static LocalDate startOf(int year) {
        return LocalDate.of(year, 1, 1);
    }
}
