package co.edu.unicauca.piedrazul.backend.appointment.application;

import co.edu.unicauca.piedrazul.backend.appointment.domain.port.output.AppointmentRepository;
import co.edu.unicauca.piedrazul.backend.appointment.eligibility.AppointmentPatientContact;
import co.edu.unicauca.piedrazul.backend.patients.PatientModuleApi;
import co.edu.unicauca.piedrazul.backend.patients.api.dto.internal.PatientData;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

@Service
public class AppointmentPatientContactService implements AppointmentPatientContact {

    private final AppointmentRepository appointmentRepository;
    private final PatientModuleApi patientModuleApi;

    public AppointmentPatientContactService(
            AppointmentRepository appointmentRepository,
            PatientModuleApi patientModuleApi
    ) {
        this.appointmentRepository = appointmentRepository;
        this.patientModuleApi = patientModuleApi;
    }

    // Fuera de toda transacción, como la elegibilidad: el contexto de persistencia del llamador no
    // puede devolver una ficha anterior a la última confirmada.
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Optional<String> currentEmail(UUID appointmentId) {
        return patientModuleApi.findById(appointmentRepository.findById(appointmentId).getIdPatient())
                .map(PatientData::email);
    }
}
