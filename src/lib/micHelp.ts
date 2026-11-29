// Messages d'aide affichés quand le micro ne démarre pas.
import type { MicErrorCode } from "../audio/mic";

export function micHelp(isMac: boolean): Record<MicErrorCode, { title: string; steps: string[] }> {
  return {
    iframe: {
      title: "Cet aperçu bloque le micro.",
      steps: [
        "Ouvrez l’appli dans Chrome à son adresse web plutôt que dans cet aperçu.",
        "Ouvrez-le depuis le dossier Téléchargements avec Chrome (clic droit → Ouvrir avec → Google Chrome).",
        "Cliquez sur « Activer le micro » puis sur « Autoriser » dans la fenêtre de Chrome.",
      ],
    },
    insecure: {
      title: "Ce lecteur ne donne pas accès au micro.",
      steps: [
        "Le fichier est sans doute ouvert dans un aperçu (application Fichiers, messagerie, téléphone).",
        "Ouvrez-le dans Chrome, Edge ou Firefox sur un ordinateur : glissez le fichier dans une fenêtre du navigateur.",
      ],
    },
    denied: {
      title: "Chrome a bloqué le micro pour cette page.",
      steps: [
        "Cliquez sur l’icône à gauche de l’adresse, en haut de la fenêtre (ⓘ ou réglages).",
        "À la ligne « Micro », choisissez « Autoriser ».",
        "Rechargez la page (F5 ou ⌘R), puis cliquez de nouveau sur « Activer le micro ».",
      ],
    },
    system: {
      title: isMac ? "macOS empêche Chrome d’utiliser le micro." : "Windows empêche Chrome d’utiliser le micro.",
      steps: isMac
        ? [
            "Ouvrez Réglages Système → Confidentialité et sécurité → Microphone.",
            "Activez Google Chrome dans la liste.",
            "Quittez complètement Chrome (⌘Q), rouvrez-le, puis rechargez la page.",
          ]
        : [
            "Ouvrez Paramètres → Confidentialité et sécurité → Microphone.",
            "Activez « Autoriser les applications de bureau à accéder au microphone ».",
            "Redémarrez Chrome, puis rechargez la page.",
          ],
    },
    notfound: {
      title: "Aucun micro détecté.",
      steps: ["Branchez un micro ou un casque avec micro.", "Rechargez la page et réessayez."],
    },
    busy: {
      title: "Le micro est déjà utilisé.",
      steps: ["Fermez Zoom, Teams, Discord ou tout autre logiciel qui utilise le micro.", "Réessayez."],
    },
    unknown: {
      title: "Le micro n’a pas pu démarrer.",
      steps: [
        "Rechargez la page et réessayez.",
        "Si le problème persiste, essayez un autre navigateur (Chrome ou Edge).",
      ],
    },
  };
}
