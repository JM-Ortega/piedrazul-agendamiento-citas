package co.edu.unicauca.piedrazul.backend.medicalCheckup.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.RequiredArgsConstructor;

import java.time.LocalDate;
import java.util.UUID;

@Getter
@Entity
@RequiredArgsConstructor
@Table(name = "clinical_history")
public class MedicalCheckup {

    public static final String DEFAULT_DESCRIPTION = "Sin observación";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @Column(name = "patient_id", nullable = false, updatable = false)
    private UUID idPatient;

    @Column(name = "appointment_id", nullable = false, updatable = false)
    private UUID idAppointment;

    @Column(name = "date_attention", nullable = false, updatable = false)
    private LocalDate attendedAt;

    @Column(name = "doctor_name", nullable = false, updatable = false, length = 200)
    private String doctor_name;

    @Column(name = "description", nullable = false, length = 700)
    private String description;

    public MedicalCheckup(UUID idPatient, UUID idAppointment, LocalDate attendedAt, String doctor_name, String description) {
        this.idPatient = idPatient;
        this.idAppointment = idAppointment;
        this.attendedAt = attendedAt;
        this.doctor_name = doctor_name;
        this.description = descriptionOrDefault(description);
    }

    public void updateDescription(String description) {
        this.description = descriptionOrDefault(description);
    }

    // Toda atención queda con una observación; si el médico no escribe nada se guarda el texto por defecto
    private static String descriptionOrDefault(String description) {
        return (description == null || description.isBlank()) ? DEFAULT_DESCRIPTION : description;
    }
}
