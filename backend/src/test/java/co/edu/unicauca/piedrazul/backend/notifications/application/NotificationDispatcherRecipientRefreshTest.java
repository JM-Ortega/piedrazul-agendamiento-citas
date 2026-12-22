package co.edu.unicauca.piedrazul.backend.notifications.application;

import co.edu.unicauca.piedrazul.backend.appointment.eligibility.AppointmentPatientContact;
import co.edu.unicauca.piedrazul.backend.notifications.application.DispatchTestSupport.MutableClock;
import co.edu.unicauca.piedrazul.backend.notifications.application.DispatchTestSupport.StubProvider;
import co.edu.unicauca.piedrazul.backend.notifications.application.template.TemplateRenderer;
import co.edu.unicauca.piedrazul.backend.notifications.domain.model.*;
import co.edu.unicauca.piedrazul.backend.notifications.domain.policy.ChannelFallbackPolicy;
import co.edu.unicauca.piedrazul.backend.notifications.domain.policy.RetryPolicy;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.ClaimedSchedule;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.DeliveryOutcome;
import co.edu.unicauca.piedrazul.backend.notifications.domain.port.output.NotificationProvider;
import co.edu.unicauca.piedrazul.backend.notifications.infrastructure.template.InMemoryNotificationTemplateProvider;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static co.edu.unicauca.piedrazul.backend.notifications.application.DispatchTestSupport.*;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * El correo vigente del recordatorio llega al proveedor y queda en el almacén, con una fuente de
 * contacto independiente de la notificación. Con el doble en memoria solo se comprueba el contrato
 * del despachador; la persistencia real se demuestra en los IT. Datos exclusivamente sintéticos.
 */
class NotificationDispatcherRecipientRefreshTest {

    private static final String STORED = "sintetico@example.test";

    private final InMemoryDispatchStore store = new InMemoryDispatchStore();
    private final MutableClock clock = new MutableClock(NOW);
    private final AtomicReference<Optional<String>> current = new AtomicReference<>(Optional.of(STORED));
    private final AtomicInteger lookups = new AtomicInteger();

    @Test
    void theCurrentAddressIsWhatTheProviderReceivesAndTheStoreKeeps() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("corregido@example.test"));

        dispatch(store.seedAndClaim(reminder, NOW), email);

        assertThat(email.addresses).containsExactly("corregido@example.test");
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo("corregido@example.test");
        assertThat(store.notification(reminder.getId()).getStatus()).isEqualTo(NotificationStatus.ACCEPTED);
    }

    @Test
    void anUnchangedAddressWritesNoRecipientUpdate() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));

        dispatch(store.seedAndClaim(reminder, NOW), email);

        assertThat(email.addresses).containsExactly(STORED);
        assertThat(store.appliedWrites).allSatisfy(write -> assertThat(write.recipientEmail()).isNull());
    }

    @Test
    void theStoredAddressFollowsTheAddressOfEachAttempt() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.RETRYABLE))
                .then(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("primero@example.test"));

        ClaimedSchedule first = store.seedAndClaim(reminder, NOW);
        dispatch(first, email);
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo("primero@example.test");

        current.set(Optional.of("segundo@example.test"));
        dispatch(store.reclaim(first.scheduleId(), NOW), email);

        assertThat(email.addresses).containsExactly("primero@example.test", "segundo@example.test");
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo("segundo@example.test");
    }

    @Test
    void aRejectedWriteLeavesTheStoredAddressUntouched() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("corregido@example.test"));
        ClaimedSchedule claim = store.seedAndClaim(reminder, NOW);
        // Otro proceso cierra el schedule justo antes de la escritura: se pierde la propiedad.
        store.beforeWrite = write -> store.forceScheduleStatus(claim.scheduleId(), ScheduleStatus.CANCELLED, NOW);

        dispatch(claim, email);

        assertThat(email.calls()).isZero();
        assertThat(store.appliedWrites).isEmpty();
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo(STORED);
    }

    @Test
    void aFailingWriteLeavesTheStoredAddressUntouched() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("corregido@example.test"));
        store.beforeWrite = write -> {
            if (write.recipientEmail() != null) {
                throw new IllegalStateException("fallo sintético de escritura");
            }
        };

        dispatch(store.seedAndClaim(reminder, NOW), email);

        assertThat(email.calls()).isZero();
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo(STORED);
    }

    @Test
    void aMissingAddressNeverFallsBackToTheStoredOne() {
        Notification reminder = appointment(STORED);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.empty());

        dispatch(store.seedAndClaim(reminder, NOW), email);

        assertThat(email.calls()).isZero();
        assertThat(store.notification(reminder.getId()).getStatus()).isEqualTo(NotificationStatus.FAILED);
    }

    @Test
    void aPossiblyAcceptedAttemptIsNeverReplayedWhateverTheCurrentAddress() {
        Notification reminder = appointment(STORED);
        ClaimedSchedule claim = store.seedAndClaim(reminder, NOW);
        NotificationAttempt previous = NotificationAttempt.create(reminder.getId(), claim.scheduleId(),
                NotificationChannel.EMAIL, "stub-email", 1, NOW);
        previous.markProcessing(NOW);
        store.putAttempt(previous);
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("corregido@example.test"));

        dispatch(new ClaimedSchedule(claim.scheduleId(), 1), email);

        assertThat(email.calls()).isZero();
        assertThat(lookups).hasValue(0);
        assertThat(store.notification(reminder.getId()).getRecipient().email()).isEqualTo(STORED);
    }

    @Test
    void onlyTheReminderResolvesTheCurrentAddress() {
        Notification otp = otp();
        StubProvider email = StubProvider.email(() -> outcome(DeliveryOutcome.ACCEPTED));
        current.set(Optional.of("otro@example.test"));

        dispatch(store.seedAndClaim(otp, NOW), email);

        assertThat(lookups).hasValue(0);
        assertThat(email.addresses).containsExactly(STORED);
    }

    private void dispatch(ClaimedSchedule claim, NotificationProvider... providers) {
        AppointmentPatientContact contact = appointmentId -> {
            lookups.incrementAndGet();
            return current.get();
        };

        new NotificationDispatcherService(
                store,
                new ProviderRegistry(List.of(providers)),
                new TemplateRenderer(new InMemoryNotificationTemplateProvider()),
                new RetryPolicy(),
                new ChannelFallbackPolicy(),
                new RecipientEmailPolicy(VALIDATOR),
                appointmentId -> true,
                contact,
                false,
                clock
        ).dispatch(claim);
    }
}
