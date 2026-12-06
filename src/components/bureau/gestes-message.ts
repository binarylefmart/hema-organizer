import type { GesteOffert } from "@/components/ui/choix-geste";

/**
 * **Les gestes d'un message du Bureau** — module pur, sur le modèle de `gestes-evenement.ts` : la
 * liste ne propose que ce qui s'applique (selon l'état du message et ce qu'il porte), chaque geste
 * dit ce qu'il fait avant qu'on appuie, et les gestes qui enlèvent quelque chose sont rouges.
 */
export const GESTES_MESSAGE = ["publier", "modifier", "epingler", "desepingler", "archiver", "desarchiver", "relancer", "exporter", "telecharger", "drive", "deprogrammer", "supprimer"] as const;
export type GesteMessage = (typeof GESTES_MESSAGE)[number];
export type GesteMessageOffert = GesteOffert & { geste: GesteMessage };

export type EtatMessage = {
  titre: string;
  statut: string;
  epingle: boolean;
  /** Archivé (période finie, ou à la main) */
  archive?: boolean;
  documents: number;
  /** Personnes à relancer (confirmation de lecture demandée, pas encore donnée) */
  aRelancer: number;
  lienDrive: string;
};

/** En mode modification, un message publié se corrige dans le formulaire de la page : pas de geste « modifier ». */
export type OptionsGestes = { formulaireSurPlace?: boolean };

export function gestesMessage(m: EtatMessage, options: OptionsGestes = {}): GesteMessageOffert[] {
  const g: GesteMessageOffert[] = [];
  const publie = m.statut === "PUBLIE";
  if (!publie) {
    g.push({
      geste: "publier",
      libelle: "Publier maintenant",
      bouton: "Publier maintenant",
      explication: { titre: "Le message part tout de suite.", phrases: ["Ses destinataires sont comptés maintenant, et les notifications cochées partent."] },
      confirmation: `Publier « ${m.titre} » maintenant ? Les notifications cochées partiront.`,
      fait: "Message publié.",
    });
  }
  if (!(publie && options.formulaireSurPlace)) g.push({
    geste: "modifier",
    libelle: publie ? "Modifier le message" : m.statut === "PROGRAMME" ? "Modifier l'envoi programmé" : "Reprendre le brouillon",
    bouton: publie ? "Modifier le message" : "Ouvrir dans le formulaire",
    explication: publie
      ? { titre: "Le titre, le texte et la catégorie se corrigent.", phrases: ["Aucune notification ne repart : les destinataires verront « modifié le… »."] }
      : { titre: "Le message se recharge dans le formulaire.", phrases: ["Tout se change : texte, documents, destinataires, canaux, options, date d'envoi."] },
    fait: "Ouverture…",
  });
  if (publie) {
    g.push(
      m.epingle
        ? {
            geste: "desepingler",
            libelle: "Désépingler",
            bouton: "Désépingler",
            explication: { titre: "Le message quitte la tête de page.", phrases: ["Il s'archivera de nouveau à la fin de sa période."] },
            fait: "Message désépinglé.",
          }
        : {
            geste: "epingler",
            libelle: "Épingler en tête",
            bouton: "Épingler",
            explication: { titre: "Le message reste en tête de page.", phrases: ["Tant qu'il est épinglé, il n'est jamais archivé ni effacé."] },
            fait: "Message épinglé.",
          },
    );
    if (!m.epingle) {
      g.push(
        m.archive
          ? {
              geste: "desarchiver",
              libelle: "Remettre en cours",
              bouton: "Remettre en cours",
              explication: { titre: "Le message et ses documents reviennent dans « En cours ».", phrases: ["Un document archivé seul, à la main, le reste."] },
              fait: "Message remis en cours.",
            }
          : {
              geste: "archiver",
              libelle: "Archiver le message",
              bouton: "Archiver",
              explication: {
                titre: "Le message et ses documents passent dans « Archivés ».",
                phrases: ["Ils seront effacés au bout du délai réglé par le club (deux ans par défaut), après plusieurs rappels. Un document gardé en cours à la main le reste."],
              },
              fait: "Message archivé.",
            },
      );
    }
    if (m.aRelancer > 0) {
      g.push({
        geste: "relancer",
        libelle: `Relancer (${m.aRelancer} personne${m.aRelancer > 1 ? "s" : ""})`,
        bouton: `Relancer ${m.aRelancer} personne${m.aRelancer > 1 ? "s" : ""}`,
        explication: { titre: "Un rappel part à qui n'a pas confirmé sa lecture.", phrases: ["Par email et sur le téléphone, une fois par jour au plus pour chacun."] },
        confirmation: `Relancer ${m.aRelancer} personne${m.aRelancer > 1 ? "s" : ""} qui n'${m.aRelancer > 1 ? "ont" : "a"} pas confirmé ?`,
        fait: "Relance envoyée.",
      });
    }
    g.push({
      geste: "exporter",
      libelle: "Exporter le message",
      bouton: "Exporter",
      explication: { titre: "Une page HTML du message se télécharge.", phrases: ["Lisible partout et imprimable en PDF : texte, auteur, destinataires, réponses."] },
      fait: "Téléchargement…",
    });
    if (m.documents > 0) {
      g.push({
        geste: "telecharger",
        libelle: "Tout télécharger (.zip)",
        bouton: "Tout télécharger",
        explication: { titre: "Une archive .zip se télécharge.", phrases: ["Le message (page et texte) et toutes ses pièces jointes."] },
        fait: "Téléchargement…",
      });
    }
    if (m.lienDrive) {
      g.push({
        geste: "drive",
        libelle: "Copier sur le Drive du club",
        bouton: "Ouvrir le Drive",
        explication: { titre: "Le Drive du club s'ouvre dans un nouvel onglet.", phrases: ["Exporte ou télécharge d'abord le message, puis dépose-le sur le Drive."] },
        fait: "Ouverture…",
      });
    }
  }
  if (m.statut === "PROGRAMME") {
    g.push({
      geste: "deprogrammer",
      libelle: "Remettre en brouillon",
      bouton: "Remettre en brouillon",
      explication: { titre: "L'envoi programmé est annulé.", phrases: ["Le message revient dans les brouillons : rien ne part."] },
      confirmation: "Ne plus envoyer ce message à la date prévue ? Il revient dans les brouillons.",
      fait: "Revenu dans les brouillons.",
    });
  }
  g.push({
    geste: "supprimer",
    libelle: "Effacer le message",
    bouton: "Effacer le message",
    explication: {
      titre: "Le message disparaît pour tout le monde.",
      phrases: [m.documents > 0 ? `Ses ${m.documents} document${m.documents > 1 ? "s" : ""} et ses réponses partent avec lui.` : "Ses réponses partent avec lui."],
    },
    confirmation: `Effacer « ${m.titre} »${m.documents > 0 ? " et ses documents" : ""} ? Ses destinataires ne pourront plus le lire.`,
    definitif: true,
    fait: "Message effacé.",
  });
  return g;
}
