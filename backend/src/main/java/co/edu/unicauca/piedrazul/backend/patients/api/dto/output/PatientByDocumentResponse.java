package co.edu.unicauca.piedrazul.backend.patients.api.dto.output;

/**
 * Respuesta de la consulta por documento: los datos del paciente más el aviso de
 * que debe actualizar su tipo de documento.
 */
public class PatientByDocumentResponse extends PatientResponse {

    private final boolean documentTypeUpdateRequired;

    public PatientByDocumentResponse(PatientResponse patient, boolean documentTypeUpdateRequired) {
        super(
                patient.getId(),
                patient.getUserId(),
                patient.getIdentificationType(),
                patient.getIdentification(),
                patient.getFirstName(),
                patient.getLastName(),
                patient.getPhone(),
                patient.getEmail(),
                patient.getSex(),
                patient.getBirthDate(),
                patient.getGuardianPhone()
        );
        this.documentTypeUpdateRequired = documentTypeUpdateRequired;
    }

    public boolean isDocumentTypeUpdateRequired() {
        return documentTypeUpdateRequired;
    }
}
