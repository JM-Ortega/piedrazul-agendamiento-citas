package co.edu.unicauca.piedrazul.backend.report.integration;

import co.edu.unicauca.piedrazul.backend.doctors.DoctorExternalService;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

@Component
public class DoctorDataClient {

    private final DoctorExternalService doctorExternalService;

    public DoctorDataClient(DoctorExternalService doctorExternalService) {
        this.doctorExternalService = doctorExternalService;
    }

    // Nombre(s) de pila por id de doctor, en una sola consulta
    public Map<UUID, String> getDoctorFirstNames(Collection<UUID> doctorIds) {
        return doctorExternalService.getDoctorFirstNames(doctorIds);
    }
}
