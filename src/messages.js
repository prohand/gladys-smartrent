// -----------------------------------------------------------------------------
// User-facing texts shown by the code (connection status, action results,
// widget), in the four languages of the manifest. Gladys picks the user's
// language, with `en` as the fallback.
// -----------------------------------------------------------------------------

export const MESSAGES = {
  notConfigured: {
    en: 'Enter the e-mail and password of your SmartRent account, then save.',
    fr: "Saisissez l'e-mail et le mot de passe de votre compte SmartRent, puis enregistrez.",
    de: 'Geben Sie E-Mail und Passwort Ihres SmartRent-Kontos ein und speichern Sie.',
    es: 'Introduzca el correo y la contraseña de su cuenta SmartRent y guarde.',
  },
  invalidCredentials: {
    en: 'SmartRent refused the e-mail or the password.',
    fr: "SmartRent a refusé l'e-mail ou le mot de passe.",
    de: 'SmartRent hat die E-Mail oder das Passwort abgelehnt.',
    es: 'SmartRent rechazó el correo o la contraseña.',
  },
  tfaRequired: {
    en: 'SmartRent sent you a verification code: enter it in "Two-factor code" and save.',
    fr: 'SmartRent vous a envoyé un code de vérification : saisissez-le dans « Code à deux facteurs » et enregistrez.',
    de: 'SmartRent hat Ihnen einen Bestätigungscode gesendet: Geben Sie ihn unter „Zwei-Faktor-Code“ ein und speichern Sie.',
    es: 'SmartRent le envió un código de verificación: introdúzcalo en «Código de dos factores» y guarde.',
  },
  tfaInvalid: {
    en: 'Code refused or expired. SmartRent sent a new one: enter it and save.',
    fr: 'Code refusé ou expiré. SmartRent en a envoyé un nouveau : saisissez-le et enregistrez.',
    de: 'Code abgelehnt oder abgelaufen. SmartRent hat einen neuen gesendet: Geben Sie ihn ein und speichern Sie.',
    es: 'Código rechazado o caducado. SmartRent envió uno nuevo: introdúzcalo y guarde.',
  },
  unreachable: {
    en: 'SmartRent cannot be reached, new attempt in a moment.',
    fr: 'SmartRent est injoignable, nouvel essai dans un instant.',
    de: 'SmartRent ist nicht erreichbar, neuer Versuch in Kürze.',
    es: 'No se puede contactar con SmartRent, nuevo intento en un momento.',
  },
  notConnected: {
    en: 'The integration is not connected to SmartRent.',
    fr: "L'intégration n'est pas connectée à SmartRent.",
    de: 'Die Integration ist nicht mit SmartRent verbunden.',
    es: 'La integración no está conectada a SmartRent.',
  },
};

/** "Connected: 3 devices on 1 hub." */
export function connectedMessage(deviceCount, hubCount) {
  return {
    en: `Connected: ${deviceCount} device(s) on ${hubCount} hub(s).`,
    fr: `Connecté : ${deviceCount} appareil(s) sur ${hubCount} hub(s).`,
    de: `Verbunden: ${deviceCount} Gerät(e) an ${hubCount} Hub(s).`,
    es: `Conectado: ${deviceCount} dispositivo(s) en ${hubCount} hub(s).`,
  };
}

/** Widget toast after "Lock all". */
export function lockedAllMessage(count) {
  if (count === 0) {
    return {
      en: 'Every door is already locked.',
      fr: 'Toutes les portes sont déjà verrouillées.',
      de: 'Alle Türen sind bereits verriegelt.',
      es: 'Todas las puertas ya están cerradas.',
    };
  }
  return {
    en: `Locking ${count} door(s)…`,
    fr: `Verrouillage de ${count} porte(s)…`,
    de: `${count} Tür(en) werden verriegelt…`,
    es: `Cerrando ${count} puerta(s)…`,
  };
}

export function refreshedMessage(deviceCount) {
  return {
    en: `${deviceCount} device(s) refreshed.`,
    fr: `${deviceCount} appareil(s) actualisé(s).`,
    de: `${deviceCount} Gerät(e) aktualisiert.`,
    es: `${deviceCount} dispositivo(s) actualizado(s).`,
  };
}
