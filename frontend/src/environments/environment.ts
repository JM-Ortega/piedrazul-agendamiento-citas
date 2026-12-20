export const environment = {
  production: true,
  apiUrl: 'https://api.piedrazul.org/api',
  keycloak: {
    url: 'https://auth.piedrazul.org',
    realm: 'piedrazul',
    clientId: 'piedrazul-frontend',
  },
  contact: {
    whatsapp: '3206597038',
    whatsappDisplay: '320 659 7038',
    phone: '3126069041',
    phoneDisplay: '312 606 9041',
  },
  /**
   * Fiabilidad del guardado de atenciones y de la conectividad. Todos los
   * tiempos son en milisegundos salvo que el nombre diga otra cosa.
   */
  reliability: {
    /** Renovación del token (Keycloak): plazo y mecanismo de desactivación. */
    refresh: {
      /** Si es `false`, no se instala el plazo sobre la renovación del token. */
      deadlineEnabled: true,
      deadlineMs: 10_000,
      /** Validez mínima del token (segundos) para guardar sin renovarlo. */
      minValiditySeconds: 30,
    },
    save: {
      /** Máximo de espera ANTES de enviar; vencido, el intento se descarta. */
      preDispatchBackstopMs: 15_000,
      /** Aviso de que la confirmación tarda (la petición sigue activa). */
      pendingOutcomeNoticeMs: 30_000,
    },
    health: {
      probeTimeoutMs: 5_000,
      retryBaseMs: 2_000,
      retryCapMs: 30_000,
    },
  },
  session: {
    /** Minutos de inactividad permitidos por rol.
     * `default` aplica si el rol es desconocido.
     */
    inactivityMinutes: {
      PATIENT: 15,
      SCHEDULER: 480,
      DOCTOR: 480,
      ADMIN: 480,
      AUDITOR: 15,
      default: 15,
    } as Record<string, number>,
  },
};
