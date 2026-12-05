import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/current-user";
import { EncartCodesActivation } from "@/components/admin/EncartCodesActivation";
import { db } from "@/lib/db";
import { ROLE_LABELS, type Role } from "@/lib/constants";
import { can, canEditUser, estCompteDeService } from "@/lib/permissions";
import { creerMembre, definirActif, definirActifTous, definirEmailMembre, envoyerInvitationMembre, envoyerLienMembre, reinitialiserAccesMembre, supprimerMembre } from "@/actions/membres";
import { aDejaUnAcces, periodeDuLien } from "@/lib/membres";
import { Carte } from "@/components/ui/Carte";
import { Pastille, PastillePersonne } from "@/components/ui/Pastille";
import { Case, Champ } from "@/components/ui/Champ";
import { GestesProposes, type GestePret } from "@/components/ui/GestesProposes";
import { renvoyerTousLesLiens } from "@/actions/periodes";
import { ChampListe } from "@/components/ui/ChampListe";
import { FormulaireAction } from "@/components/ui/FormulaireAction";
import { Volet } from "@/components/ui/Volet";
import { LienBouton } from "@/components/ui/Bouton";
import { Icone } from "@/components/ui/Icone";
import { Cellule, Ligne, Tableau, type PalierTableau } from "@/components/ui/Tableau";
import { etatDuLien, LEGENDE_LIEN, type TonLien } from "./etat-lien";
import { libelleAfficher, libelleCompteur, LIBELLE_REPLIER, LIGNES_VISIBLES } from "@/components/seances/listes";
import { ImportCsv } from "./ImportCsv";
import { SelecteurRole } from "./SelecteurRole";
import { LIBELLE_BUREAU, LIBELLE_GROUPE_BUREAU } from "./bureau";
import { CaseGroupeBureau } from "./CaseGroupeBureau";
import { CaseMembre, ZoneSelection } from "./SelectionRoles";
import { ChoixToutLeMonde } from "./ChoixToutLeMonde";
import { HorsTelephone, RubriquesVolet } from "./RubriquesVolet";
import { gestesTousProposes, type ChiffresTous, type GesteTous } from "./choix-geste";
import { gestesFiche, type GesteFiche } from "./gestes-fiche";
import { envoyerInvitationsEnMasse, reinitialiserAccesEnMasse, revoquerLienMembre, revoquerLiensEnMasse } from "./actions";
import { DEJA_ENTRE, JAMAIS_ENTRE, lienVivant, perimetreToutLeMonde, RECOIT_INVITATION } from "./tout-le-monde";
import { AdresseEmail } from "@/components/ui/AdresseEmail";
import {
  texteConfirmationInvitationsTous,
  texteConfirmationReinitialisationTous,
  texteConfirmationReinitialisationUnitaire,
  texteConfirmationRenvoiTous,
  texteConfirmationRevocationTous,
} from "./selection-liens";

export const metadata: Metadata = { title: "Membres" };

/**
 * **Combien de comptes partent avec la page.**
 *
 * C'est la taille de page **déjà retenue pour les autres longues listes de l'espace admin** (journal
 * d'audit, sessions de connexion) : cinquante. Le plafond des listes *repliables*
 * (`LIGNES_VISIBLES`, vingt lignes) ne convient pas ici, et pour une raison de fond — là-bas,
 * déplier ne coûte rien, tout est déjà dans la page ; ici, la coupe est une vraie requête, et chaque
 * « voir la suite » est un aller-retour serveur. Couper à vingt ferait payer ce trajet à **un club
 * de vingt-deux**, qui n'a aucun problème de longueur : deux de ses membres disparaîtraient derrière
 * un chargement.
 *
 * Cinquante laisse donc un club ordinaire intact — aucune différence, c'est la règle — et empêche
 * malgré tout l'annuaire d'un grand club de partir entier, avec les périodes et les liens de chaque
 * compte. Au-delà, on ne parcourt plus l'annuaire : on y cherche quelqu'un, et `?q=` est là pour ça.
 */
const PAR_PAGE = 50;

/**
 * **À partir de quelle largeur l'annuaire se déplie en vrai tableau : 1 024 px**.
 *
 * Le `Tableau` du dépôt bascule par défaut à 768 px, et c'est le bon seuil pour ses cinq autres
 * écrans — leurs pages restent dans la colonne de lecture, un tableau de 520 px y tient. **Ici non.**
 * Cet écran est déclaré large (`ECRANS_LARGES`, `admin/layout.tsx`), et la constante
 * d'élargissement de l'espace admin (`src/components/ui/pleine-largeur.ts`) ne s'applique qu'**à
 * partir de 1 024 px** : entre 768 et 1 023 px, la page vaut encore 48 rem, soit 736 px pour
 * cinq colonnes dont **deux portent des adresses email**. Mesurée, une adresse du club en fait 280 —
 * deux d'entre elles et il ne reste rien pour le nom, l'état du lien et le bouton.
 *
 * Le tableau attend donc **le pixel exact où la page s'élargit** : en dessous, la pile de fiches de
 * `Tableau` montre tout sans rien serrer (c'est l'écran d'aujourd'hui, à la ligne près) ; au-dessus,
 * la page fait au moins 976 px et les cinq colonnes respirent. Deux seuils qui se suivent au lieu de
 * se croiser : c'est ce qui évite la tablette où une colonne de lecture porte un tableau trop large,
 * défaut que le dépôt a déjà payé (« `lg:` mesure la FENÊTRE, pas le conteneur », `CLAUDE.md`).
 */
const PALIER_TABLEAU: PalierTableau = "lg";

/**
 * **La lettre de rangement d'une personne**, accents retirés : « Élodie » se range à E, entre
 * « Eliot » et « Emma », et non dans un ailleurs typographique où personne ne la cherche.
 */
function initiale(personne: { prenom: string; nom: string }): string {
  const texte = (personne.prenom || personne.nom).normalize("NFD").replace(/\p{Diacritic}/gu, "");
  return (texte.charAt(0) || "?").toUpperCase();
}

type Props = { searchParams: Promise<{ q?: string; inactifs?: string; tout?: string }> };

/**
 * **Cochée dans la sélection multiple, au téléphone** : la ligne prend le fond doux et un contour de la
 * couleur principale, lus sur sa case (`:has`) — la page reste rendue côté serveur.
 */
const LIGNE_COCHEE =
  "tel:rounded-xl tel:has-[[data-case-selection]:checked]:bg-primaire-doux tel:has-[[data-case-selection]:checked]:ring-2 tel:has-[[data-case-selection]:checked]:ring-inset tel:has-[[data-case-selection]:checked]:ring-primaire";

/** La puce de la légende, aux couleurs pleines des pastilles (`Pastille`). */
/** Les deux boutons d'export : secondaires (ils ne modifient rien), cible tactile de 48 px. */
const CLASSE_EXPORT =
  "inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-bordure bg-surface px-5 font-semibold no-underline";

const PUCE_LIEN: Record<TonLien, string> = { vert: "bg-vert", ocre: "bg-ocre", rouge: "bg-rouge", neutre: "bg-texte-secondaire/40" };

export default async function PageMembres({ searchParams }: Props) {
  const acteur = await requirePermission("members.view");
  const { q = "", inactifs, tout } = await searchParams;
  /*
   * **Ces tests ne discriminent plus personne aujourd'hui.** L'écran a déménagé sous `/admin` : il
   * est gardé par `members.view`, réservée au seul ADMIN et exigeant en plus une session forte.
   * Quiconque lit cette page a donc déjà tous les droits testés ci-dessous — ils sont vrais à coup
   * sûr.
   *
   * On les garde quand même : `members.view` est volontairement **distincte** des gestes d'écriture
   * (voir `src/lib/permissions.ts`), précisément pour qu'on puisse rouvrir la consultation de
   * l'annuaire à l'encadrement sans rouvrir les gestes. Le jour où cette ligne bougera, l'écran
   * saura déjà quoi cacher ; les effacer reviendrait à refaire ce travail sous la pression.
   */
  /*
   * **Renommé** : la variable s'appelait `estAdmin`, et ce mot est devenu le nom d'une colonne de
   * la base (`User.estAdmin`, « du bureau, en supplément »). Deux sens pour un mot sur le même
   * écran, dont l'un parle de l'acteur et l'autre de chaque ligne, est exactement le genre de
   * confusion qui fait écrire la mauvaise garde. Ici il s'agit de **ce que l'acteur a le droit de
   * faire** : la désactivation de tout le club est réservée au bureau (et épargne le portail et
   * l'acteur lui-même : même filtre qu'en base).
   */
  const peutGererLesAdmins = can(acteur, "admins.manage");
  const perimetreMasse = { service: false, id: { not: acteur.id } };
  const filtre = {
    // Le compte de connexion du portail n'est pas une personne du club : il vit dans Administration → Comptes
    service: false,
    ...(inactifs ? {} : { actif: true }),
    ...(q ? { OR: [{ prenom: { contains: q } }, { nom: { contains: q } }, { email: { contains: q } }] } : {}),
  };
  /*
   * **La coupe se fait en base, pas à l'affichage.** L'annuaire d'un club de quatre-vingts partait
   * entier à chaque ouverture — avec, pour chaque compte, ses périodes, puis deux agrégats sur les
   * liens : replier n'y aurait rien changé, un `<details>` fermé garde tout son contenu dans la
   * page. Cinquante comptes suffisent à voir qu'on est au bon endroit ; au-delà, on cherche quelqu'un, et
   * la recherche `?q=` est déjà là pour ça.
   *
   * « Afficher les N autres comptes » est un **lien**, pas un bouton : l'écran reste un composant
   * serveur, et le retour du navigateur ramène la liste courte.
   *
   * **Ce n'est donc pas le dévoilement par tranches des autres listes**, et ce lien n'en prend pas
   * les mots (« les 20 suivantes ») : là-bas, les lignes cachées sont déjà dans la page et l'appui
   * n'est qu'un geste d'affichage ; ici, chaque appui est une requête. Un « suivantes » qui déclenche
   * un aller-retour serveur mentirait sur ce qu'il coûte. Ce que l'annuaire emprunte, en revanche,
   * c'est **le compteur** (`libelleCompteur`, « 50 sur 80 ») : « où j'en suis dans cette liste » doit
   * se lire de la même façon partout, que la suite vienne du navigateur ou du serveur.
   *
   * **Le classement est celui de la ligne affichée : « Prénom Nom ».** Trié par nom de famille, un
   * annuaire de quatre-vingts lignes n'a plus aucune progression visible dans sa colonne de gauche —
   * il a l'air non trié, et on ne peut plus sauter à une lettre. C'est aussi le classement des
   * listes de séance (`/admin/periodes/[id]`) : deux ordres selon l'écran, c'est chercher quelqu'un
   * au mauvais endroit.
   */
  const [membres, total, periodesOuvertes, aDesactiver, aReactiver] = await Promise.all([
    db.user.findMany({
      where: filtre,
      orderBy: [{ prenom: "asc" }, { nom: "asc" }],
      ...(tout ? {} : { take: PAR_PAGE }),
      include: {
        periodes: { include: { period: { select: { nom: true, statut: true } } } },
        /*
         * **Ce qu'une suppression détruit, compté dès le rendu de la liste.** La confirmation d'une
         * suppression en masse doit annoncer les réponses de présence perdues **personne par
         * personne** (`CLAUDE.md` : « la confirmation annonce ce qui sera écrasé ») ; elle se joue
         * dans le navigateur, avant le premier appel au serveur, et ne peut donc compter que ce que
         * la page lui a donné. Un agrégat par ligne affichée (cinquante au plus, voir `PAR_PAGE`),
         * pas une lecture des réponses elles-mêmes.
         */
        _count: { select: { attendances: true } },
      },
    }),
    db.user.count({ where: filtre }),
    db.period.findMany({ where: { statut: { not: "CLOSE" } }, orderBy: { dateDebut: "desc" }, select: { id: true, nom: true, statut: true } }),
    peutGererLesAdmins ? db.user.count({ where: { ...perimetreMasse, actif: true } }) : Promise.resolve(0),
    peutGererLesAdmins ? db.user.count({ where: { ...perimetreMasse, actif: false } }) : Promise.resolve(0),
  ]);
  // Le lien de l'écran, tel qu'on doit y revenir après une action : la recherche, les inactifs et
  // l'étendue de la liste sont tous dans l'URL, et aucun ne doit se perdre en chemin.
  const lien = (voirTout: boolean) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (inactifs) p.set("inactifs", "1");
    if (voirTout) p.set("tout", "1");
    const suite = p.toString();
    return `/admin/membres${suite ? `?${suite}` : ""}`;
  };
  const restants = total - membres.length;
  const retour = lien(Boolean(tout));
  const periodeLien = periodeDuLien(periodesOuvertes);
  /*
   * État des liens personnels (libellé du bouton d'envoi, colonne « État du lien ») : trois agrégats
   * sur les seuls membres affichés, au lieu de rapatrier tous les liens de tout le monde.
   *
   * **`expiresAt` fait partie de la question, et son absence a fait mentir la colonne** : l'agrégat
   * ne filtrait que la révocation, si bien qu'un lien échu depuis cinq mois comptait comme « en
   * cours ». L'annuaire affichait donc « Lien en cours » — en gris, parmi les gens qui vont bien —
   * pour quelqu'un que `checkInvitation` refuse (`raison: "expiree"`), c'est-à-dire exactement
   * quelqu'un qui n'arrive pas à entrer. Le défaut dormait depuis longtemps, où il ne décidait que
   * du verbe d'un bouton (« Renvoyer » plutôt que « Envoyer ») ; la colonne en a fait une
   * **affirmation**. Les liens vivant quatre mois, le cas tombe à chaque charnière de trimestre.
   *
   * **Le troisième agrégat distingue « aucun lien » de « lien jamais ouvert »** : deux situations qui
   * demandent deux gestes opposés — cliquer sur « Envoyer », ou appeler la personne.
   */
  const idsAffiches = membres.map((m) => m.id);
  const maintenant = new Date();
  const [dejaOuverts, liensEnCours, liensDeLaPeriode, avecSession] = await Promise.all([
    db.invitation.groupBy({ by: ["userId"], where: { userId: { in: idsAffiches }, usedAt: { not: null } } }),
    periodeLien
      ? db.invitation.groupBy({
          by: ["userId"],
          where: { userId: { in: idsAffiches }, periodId: periodeLien.id, revokedAt: null, expiresAt: { gt: maintenant } },
        })
      : Promise.resolve([] as Array<{ userId: string }>),
    periodeLien
      ? db.invitation.groupBy({ by: ["userId"], where: { userId: { in: idsAffiches }, periodId: periodeLien.id } })
      : Promise.resolve([] as Array<{ userId: string }>),
    // Une session ouverte est l'un des quatre témoins de « déjà entré » (`aDejaUnAcces`) : un agrégat
    // de plus sur les seules lignes affichées, comme les liens.
    db.authSession.groupBy({ by: ["userId"], where: { userId: { in: idsAffiches } } }),
  ]);
  const aUneSession = new Set(avecSession.map((g) => g.userId));
  const aDejaOuvertUnLien = new Set(dejaOuverts.map((g) => g.userId));
  const aUnLienEnCours = new Set(liensEnCours.map((g) => g.userId));
  const aRecuUnLien = new Set(liensDeLaPeriode.map((g) => g.userId));
  /*
   * **Les chiffres du volet « Pour tout le monde »**, comptés avec les filtres mêmes que le serveur
   * appliquera (`tout-le-monde.ts`) : la confirmation annonce le geste, pas une estimation. Quatre
   * comptes, pas une lecture des comptes eux-mêmes.
   */
  const peutReinitialiser = can(acteur, "members.manage");
  const peutLiensTous = can(acteur, "invitations.manage") && periodeLien !== null;
  const perimetreTous = perimetreToutLeMonde(acteur);
  const compter = (where: object, si: boolean) => (si ? db.user.count({ where: { ...perimetreTous, ...where } }) : Promise.resolve(0));
  const [tousInvitation, tousDejaEntres, tousReinit, tousReinitEmails, tousJamaisEntres, tousRenvoi, tousRevocation] = await Promise.all([
    // « Envoyer l'invitation » part aux jamais entrés, actifs, avec une adresse ; les déjà entrés sont comptés à part.
    compter({ ...JAMAIS_ENTRE, actif: true, email: { not: null } }, peutLiensTous),
    compter(DEJA_ENTRE, peutLiensTous),
    // « Réinitialiser les accès » : les déjà entrés, dont ceux qui recevront l'invitation renvoyée.
    compter(DEJA_ENTRE, peutReinitialiser),
    compter({ ...DEJA_ENTRE, ...RECOIT_INVITATION }, peutReinitialiser),
    compter(JAMAIS_ENTRE, peutReinitialiser),
    // Exactement la population de `renvoyerTousLesLiens` : les inscrits actifs de la période, avec une adresse.
    peutLiensTous && periodeLien
      ? db.periodMember.count({ where: { periodId: periodeLien.id, user: { actif: true, service: false, email: { not: null } } } })
      : Promise.resolve(0),
    compter(periodeLien ? { invitations: { some: lienVivant(periodeLien.id, maintenant) } } : {}, peutLiensTous),
  ]);
  // Les trois tests qui suivent sont ceux du rappel en tête de fonction : toujours vrais ici, gardés
  // pour le jour où `members.view` se rouvrira à l'encadrement.
  // Couper l'accès de quelqu'un est une décision du bureau : les instructeurs ne verraient pas ces boutons
  const peutActiver = can(acteur, "members.activate");
  // Ouvrir un compte (formulaire ou import CSV) est réservé au bureau : inutile d'afficher un formulaire qui sera refusé
  const peutCreer = can(acteur, "members.create");
  // Le lien personnel **de quelqu'un d'autre** appartient au bureau : un instructeur consulterait
  // l'annuaire, il ne régénère plus les accès. Afficher les boutons quand même donnerait une liste
  // de gestes qui échouent tous — pire qu'une liste sans boutons.
  const peutEnvoyerLien = can(acteur, "invitations.manage");
  // Effacer un compte est le geste le plus définitif de l'annuaire : sa permission est distincte de
  // la désactivation, et la barre de masse n'en propose le bouton que si elle est accordée.
  const peutSupprimer = can(acteur, "members.delete");
  /**
   * **Les repères alphabétiques n'existent qu'au-delà du seuil partagé** (`LIGNES_VISIBLES`, 20) —
   * comme le repli, la recherche et le tri partout ailleurs. Un club de douze retrouve donc sa liste
   * telle qu'elle était, sans lettre de rangement : à douze noms on ne saute pas à une lettre, on
   * lit.
   *
   * **La sélection multiple, elle, n'a pas de seuil** — le même choix que la correction des
   * présences en masse, et pour la même raison : un seuil ferait apparaître une mécanique **le jour
   * où le club franchit vingt comptes**, une fois, sans prévenir. Elle ne coûte qu'une case par
   * ligne, et sa barre d'action reste invisible tant que rien n'est coché. Voir
   * `SelectionRoles.tsx`.
   */
  const listeLongue = membres.length > LIGNES_VISIBLES;
  /**
   * **Ce que la sélection peut atteindre : les comptes affichés que la ligne sait traiter.** Le reste
   * (le portail, soi-même, un compte du bureau qu'on ne peut pas modifier) n'a pas de case du tout —
   * plutôt qu'une case qui échouerait à l'usage —, et l'écran dit pourquoi (`texteSansCase`).
   *
   * **Le test `m.role !== "ADMIN"` a disparu, et pour deux raisons qui se cumulent** :
   *
   * 1. il ne lève **plus jamais** — `role` ne vaut plus `"ADMIN"` depuis la migration
   *    `role_de_base_et_admin_en_supplement` : la garde était devenue muette, et une garde muette qui
   *    refuse tout ou rien sans le dire est pire que pas de garde ;
   * 2. ce qu'elle protégeait n'existe plus. Un administrateur n'avait pas de case parce que changer
   *    son rôle l'aurait **rétrogradé en silence**, les trois rôles étant exclusifs. Le bureau est
   *    maintenant un supplément : les cinq gestes de masse n'écrivent jamais `estAdmin` (voir
   *    `actions.ts`), ils ne lui retirent donc rien. Il retrouve sa case, et la confirmation d'une
   *    désactivation ou d'une suppression le **nomme** (`phraseBureau`).
   *
   * **La frontière du bureau, elle, reste tenue — par `canEditUser`**, qui lit `estAdmin` et refuse
   * une cible du bureau à qui n'a pas `admins.manage`. C'est elle qui vaudra le jour où `members.view`
   * se rouvrira à l'encadrement, et le serveur pose exactement la même question.
   */
  const reglable = (m: (typeof membres)[number]) => canEditUser(acteur, m) && acteur.id !== m.id && !estCompteDeService(m);
  /**
   * **Le rôle de base se règle aussi sur sa propre ligne**. Le refus datait du temps où un rôle
   * donnait des droits ; le bureau étant devenu un supplément, le rôle de base n'ouvre plus rien —
   * et seul un administrateur peut le changer, donc quelqu'un qui a déjà tout.
   *
   * **La case à cocher, elle, reste refusée sur sa propre ligne** (`reglable` ci-dessus) : le lot
   * porte aussi la désactivation et la suppression, et celles-là enferment dehors. Deux questions
   * différentes, donc deux fonctions — les confondre, c'était offrir une case qui promettait un
   * geste que le serveur refuse.
   */
  const roleReglable = (m: (typeof membres)[number]) => canEditUser(acteur, m) && !estCompteDeService(m);
  // Qui recevra un email d'« Envoyer l'invitation » : même règle que `RECOIT_INVITATION`, lue sur la ligne.
  const recoitInvitation = (m: (typeof membres)[number]) => m.actif && Boolean(m.email) && m.periodes.some((p) => p.period.statut === "ACTIVE");
  // « Déjà entré » : la fonction des gardes serveur, nourrie par ce que la ligne a déjà lu.
  const dejaEntre = (m: (typeof membres)[number]) =>
    aDejaUnAcces({ aOuvertUnLien: aDejaOuvertUnLien.has(m.id), aUnMotDePasse: Boolean(m.passwordHash), aLaDeuxFa: Boolean(m.totpActiveAt), aUneSession: aUneSession.has(m.id) });
  // `actif` et le nombre de réponses partent avec la ligne : ce sont les deux chiffres dont la
  // confirmation a besoin — ce qui change vraiment, et ce qu'une suppression détruit. `aUnEmail` dit
  // qui peut recevoir son lien, et `estAdmin` de qui le lot coupe les droits du club : **des booléens,
  // jamais l'adresse** — quatre-vingts adresses n'ont rien à faire dans le paquet envoyé au navigateur
  // pour afficher une barre d'action.
  const selectionnables = membres.filter(reglable).map((m) => ({
    id: m.id,
    nom: `${m.prenom} ${m.nom}`,
    role: m.role,
    actif: m.actif,
    reponses: m._count.attendances,
    aUnEmail: Boolean(m.email),
    estAdmin: m.estAdmin,
    lienEnCours: aUnLienEnCours.has(m.id),
    recoitInvitation: recoitInvitation(m),
    dejaEntre: dejaEntre(m),
  }));
  /**
   * **Les lignes affichées sans case, par nature** — parce qu'une case absente sans explication se lit
   * comme un bogue (voir `texteSansCase`).
   *
   * `soiMeme` est le cas courant et le seul qui se voie aujourd'hui : on n'agit jamais sur son propre
   * compte en masse. `bureau` compte les comptes du bureau que l'acteur ne peut pas modifier — zéro
   * tant que l'annuaire est réservé au bureau, et c'est précisément pourquoi il se calcule ici plutôt
   * que de se supposer : le jour où `members.view` se rouvrira à l'encadrement, la phrase sera déjà
   * juste.
   */
  const sansCase = {
    soiMeme: membres.some((m) => m.id === acteur.id),
    bureau: membres.filter((m) => m.estAdmin && !reglable(m) && m.id !== acteur.id).length,
  };
  /*
   * **Les gestes « Pour tout le monde », composés une fois pour leurs deux présentations** : le volet
   * de l'ordinateur sous la recherche, et le volet « + Ajouter » du téléphone. Mêmes chiffres, mêmes
   * actions liées, mêmes confirmations.
   */
  const chiffresTous: ChiffresTous = {
    inviter: tousInvitation,
    dejaEntres: tousDejaEntres,
    renvoyer: tousRenvoi,
    revoquer: tousRevocation,
    reinitialiser: tousReinit,
    reinitialiserEmails: tousReinitEmails,
    jamaisEntres: tousJamaisEntres,
    desactiver: peutGererLesAdmins ? aDesactiver : 0,
    reactiver: peutGererLesAdmins ? aReactiver : 0,
    periode: periodeLien?.nom ?? null,
  };
  const actionsTous: Partial<Record<GesteTous, () => Promise<unknown>>> = {
    ...(periodeLien && tousRenvoi > 0 ? { renvoyer: renvoyerTousLesLiens.bind(null, periodeLien.id, retour) } : {}),
    ...(periodeLien && tousRevocation > 0 ? { revoquer: revoquerLiensEnMasse.bind(null, { periodId: periodeLien.id, tous: true }) } : {}),
    ...(periodeLien && tousInvitation > 0 ? { inviter: envoyerInvitationsEnMasse.bind(null, { periodId: periodeLien.id, tous: true }) } : {}),
    ...(tousReinit > 0 ? { reinitialiser: reinitialiserAccesEnMasse.bind(null, { tous: true }) } : {}),
    ...(peutGererLesAdmins && aDesactiver > 0 ? { desactiver: definirActifTous.bind(null, false, retour) } : {}),
    ...(peutGererLesAdmins && aReactiver > 0 ? { reactiver: definirActifTous.bind(null, true, retour) } : {}),
  };
  const confirmationsTous: Partial<Record<GesteTous, string>> = {
    ...(periodeLien ? { renvoyer: texteConfirmationRenvoiTous(tousRenvoi, periodeLien.nom) } : {}),
    ...(periodeLien ? { revoquer: texteConfirmationRevocationTous(tousRevocation, periodeLien.nom) } : {}),
    inviter: texteConfirmationInvitationsTous(tousInvitation, tousDejaEntres),
    reinitialiser: texteConfirmationReinitialisationTous(tousReinit, tousReinitEmails, tousJamaisEntres),
    desactiver: `Désactiver ${aDesactiver} compte${aDesactiver > 1 ? "s" : ""}, administrateurs compris ? Le vôtre et le compte de connexion du portail restent actifs. Chacun perdra l'accès immédiatement et son lien personnel cessera de fonctionner.`,
    reactiver: `Réactiver ${aReactiver} compte${aReactiver > 1 ? "s" : ""} ? Chacun retrouvera l'accès et son lien personnel fonctionnera de nouveau.`,
  };
  const gestesTous = gestesTousProposes(chiffresTous, actionsTous, confirmationsTous);
  // La portée de ces gestes, dite au-dessus d'eux dans les deux volets.
  const porteeTous = (
    <>
      Tout l&apos;annuaire, pas seulement la liste affichée. Le compte du portail n&apos;est jamais touché, et le tien seulement par le renvoi du lien.
      {periodeLien && <> Les liens sont ceux de « {periodeLien.nom} ».</>}
    </>
  );
  /*
   * **Les deux formulaires d'ajout, écrits une fois** : sous la liste sur ordinateur, dans le volet
   * « + Ajouter » au téléphone. Un seul exemplaire dans la page à la fois (`HorsTelephone`, et le
   * volet qui ne se rend qu'ouvert) : leurs champs portent des `id`.
   */
  const formulaireAjout = (
    <FormulaireAction action={creerMembre} bouton="Ajouter le membre" enCours="Ajout…">
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Prénom" name="prenom" required maxLength={60} autoComplete="off" />
        <Champ label="Nom" name="nom" required maxLength={60} autoComplete="off" />
      </div>
      <Champ
        label="Email (facultatif)"
        name="email"
        type="email"
        autoComplete="off"
        aide="Sans adresse, ce membre n'aura pas de lien personnel : l'équipe cochera sa présence pour lui."
      />
      {/* Pas d'« Administrateur » ici : un compte d'administration se crée (ou se nomme
          parmi les personnes déjà là) dans l'onglet « Comptes admin », avec ce qu'il faut
          sous les yeux — qui les a, leur double authentification, le journal.
          La liste du dépôt (`ChampListe`), plus la liste native de `Select` : son champ caché
          porte `role` dans le `FormData` exactement comme le faisait le `<select>`. L'`id`
          est explicite parce que `role` tout court est un identifiant trop banal pour une
          page qui en pose un par ligne (`role-<id>`, `SelecteurRole`). */}
      <ChampListe
        label="Rôle"
        name="role"
        id="nouveau-membre-role"
        valeur="MEMBRE"
        entrees={[
          { valeur: "MEMBRE", libelle: "Membre" },
          { valeur: "INSTRUCTEUR", libelle: "Instructeur" },
        ]}
      />
      <Case label="Bureau de l'association (écrit au club depuis la page Bureau)" name="estBureau" id="nouveau-membre-bureau" />
      <fieldset>
        <legend className="mb-1 font-semibold">Inscrire aux périodes</legend>
        {periodesOuvertes.length === 0 ? (
          <p className="text-sm text-texte-secondaire">Aucune période ouverte : la personne s&apos;inscrira à la prochaine.</p>
        ) : (
          periodesOuvertes.map((p) => (
            <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input key={`periode-${p.id}-${p.statut}`} type="checkbox" name="periodIds" value={p.id} defaultChecked={p.statut === "ACTIVE"} className="size-6 accent-primaire" />
              {p.nom} <span className="text-sm text-texte-secondaire">{p.statut === "ACTIVE" ? "(active)" : "(brouillon)"}</span>
            </label>
          ))
        )}
      </fieldset>
    </FormulaireAction>
  );
  const importCsv = <ImportCsv periodes={periodesOuvertes} />;
  return (
    <div className="flex flex-col gap-5">
      {/* Codes d'activation d'une remise à zéro de l'accès d'un membre du bureau, à transmettre. */}
      <EncartCodesActivation acteurId={acteur.id} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl">Membres</h1>
          {/* Le total, pas le nombre de lignes affichées : c'est la réponse à « combien sommes-nous ? » */}
          <p className="text-texte-secondaire">
            {total} compte{total > 1 ? "s" : ""} {inactifs ? "(actifs et inactifs)" : "actifs"}
          </p>
        </div>
        {/*
          **Au téléphone, un seul bouton plein en tête : « + Ajouter »**. Les deux formulaires d'ajout
          et les gestes sur tout le club ne sont plus sous la liste — quatre-vingts lignes plus bas —
          mais dans un volet du bas, chacun derrière son entrée. Rien n'est réécrit : ce sont les
          formulaires de l'ordinateur, mêmes champs et mêmes actions.
        */}
        {(peutCreer || gestesTous.length > 0) && (
          <RubriquesVolet
            libelle="Ajouter"
            icone="plus"
            variante="primaire"
            titre="Ajouter"
            rubriques={
              peutCreer
                ? [
                    // Une clé sur chaque contenu : ils voyagent dans un tableau jusqu'au composant client.
                    { cle: "personne", libelle: "Une personne", contenu: <Fragment key="personne">{formulaireAjout}</Fragment> },
                    { cle: "csv", libelle: "Un fichier CSV", contenu: <Fragment key="csv">{importCsv}</Fragment> },
                  ]
                : []
            }
            gestes={gestesTous}
            idGestes="geste-tous-telephone"
            ancre={peutCreer ? { id: "ajouter", cle: "personne" } : undefined}
            enTeteGestes={
              <div key="gestes-tous" className="flex flex-col gap-1 pt-3">
                <h3 className="text-lg font-bold">Gestes sur tout le club</h3>
                <p className="text-base text-texte-secondaire">{porteeTous}</p>
              </div>
            }
          />
        )}
      </div>

      {/*
        **Exporter l'annuaire** : « Exporter la liste… » mène à la page où l'on coche les colonnes du
        CSV (`/admin/membres/export`) ; « Exporter les adresses email » télécharge tout de suite les
        adresses des comptes actifs, une par ligne, à coller en « Cci » — un lien `download`, pas un
        `Link`, pour ne pas précharger une route qui écrit au journal.
      */}
      <div className="flex flex-wrap gap-3">
        <Link href="/admin/membres/export" className={CLASSE_EXPORT}>
          <Icone nom="telecharger" />
          Exporter la liste…
        </Link>
        <a href="/api/export/membres?format=adresses" download className={CLASSE_EXPORT}>
          <Icone nom="telecharger" />
          Exporter les adresses email
        </a>
      </div>

      {/*
        **La recherche vient en premier, juste sous le titre.** Elle tombait auparavant sous le bloc
        des gestes de masse : sur téléphone, le seul outil utilisable dans une liste de quatre-vingts
        comptes demandait de faire défiler pour être atteint, et il arrivait pile sous la barre
        d'onglets. Ce qui servait rarement (désactiver tout le club) est descendu en pied d'écran.
      */}
      <Carte>
        <form className="flex flex-wrap items-end gap-3" method="get">
          <div className="min-w-56 flex-1">
            <Champ label="Rechercher" name="q" type="search" defaultValue={q} placeholder="Nom, prénom ou email" />
          </div>
          {inactifs && <input type="hidden" name="inactifs" value="1" />}
          <button type="submit" className="min-h-13 rounded-xl border-2 border-bordure bg-surface px-5 font-semibold">
            Filtrer
          </button>
          <Link href={inactifs ? "/admin/membres" : "/admin/membres?inactifs=1"} className="min-h-13 self-center text-sm">
            {inactifs ? "Masquer les inactifs" : "Afficher les inactifs"}
          </Link>
        </form>

        {/*
          **Les gestes qui portent sur tout le club, dans un volet fermé sous la recherche.** Ils
          vivaient dans une carte en pied d'écran, qu'on ne trouvait pas : on cherchait « renvoyer le
          lien à tout le monde » là où sont les gestes d'une personne et d'une sélection. Ce qui avait
          fait descendre « Désactiver tous les comptes » tient toujours — un geste de fin de saison ne
          se pose pas, en rouge, sur le chemin du champ de recherche —, et le volet y répond : il vient
          **après** la recherche, fermé, ne présente qu'un bouton « Pour tout le monde », et chaque geste
          garde sa confirmation chiffrée. Hors du `<form>` de recherche : un bouton dedans le soumettrait.

          Les mêmes gestes, dans le même ordre, que la ligne et la barre de sélection : le lien, sa
          révocation, l'invitation (jamais entrés), la réinitialisation (déjà entrés), puis
          l'activation du compte. **Pas de « Supprimer tout le monde »** : la
          suppression efface les comptes et leur historique, et ne se fait qu'en les désignant.
        */}
        {(tousRenvoi > 0 || tousRevocation > 0 || tousInvitation > 0 || tousReinit > 0 || (peutGererLesAdmins && (aDesactiver > 0 || aReactiver > 0))) && (
          <div className="mt-3 flex justify-end tel:hidden">
            <Volet libelle="Pour tout le monde" libelleOuvert="Fermer" titre="Pour tout le monde" largeur="sm:w-96" groupe="membre">
              <div className="flex flex-col gap-3">
                <p className="text-sm text-texte-secondaire">{porteeTous}</p>
                {/* **Une question, un geste, un bouton** — le motif de la barre de sélection, avec les
                    chiffres de tout l'annuaire comptés ci-dessus. Seuls les gestes qui toucheraient
                    quelqu'un sont proposés, et chacun garde sa confirmation chiffrée. */}
                <ChoixToutLeMonde chiffres={chiffresTous} actions={actionsTous} confirmations={confirmationsTous} />
              </div>
            </Volet>
          </div>
        )}

        <ZoneSelection
          selectionnables={selectionnables}
          sansCase={sansCase}
          restants={restants}
          recherche={Boolean(q)}
          active={can(acteur, "members.manage")}
          peutActiver={peutActiver}
          peutSupprimer={peutSupprimer}
          /* Exactement les conditions du bouton « Renvoyer le lien » d'une ligne : la permission du
             bureau et une période vers laquelle envoyer. Sans les deux, pas de bouton — il échouerait. */
          peutRenvoyerLien={peutEnvoyerLien && periodeLien !== null}
          periodeLienId={periodeLien?.id ?? null}
        >
          {/*
            **Douze personnes prenaient 2 565 px de haut** : chacune
            occupait deux lignes — son nom avec ses pastilles, puis son adresse en dessous — et son
            bouton « Gérer » se retrouvait seul à 1 000 px du nom qu'il concerne. En tableau, les douze
            lignes tiennent sur un écran, et surtout **l'état du lien devient une colonne** : qui n'est
            jamais entré se repère en balayant une colonne, au lieu d'ouvrir douze volets l'un après
            l'autre.

            **Une seule mise en page, deux affichages** — c'est le `Tableau` du dépôt, donc le **même
            arbre** : une fiche par personne sur téléphone, chaque valeur précédée de son intitulé, et
            un vrai tableau à partir de `PALIER_TABLEAU`. Rien n'est dupliqué puis caché en CSS, et sur
            390 px l'écran garde ce qu'il était : une personne par fiche, rien de tronqué, aucun
            défilement horizontal.
          */}
          {/* **La légende du code couleur de l'état du lien**, une fois au-dessus du tableau : la
              pastille porte déjà sa situation en toutes lettres, la légende dit ce que la couleur
              demande au bureau (`LEGENDE_LIEN`, `etat-lien.ts`). */}
          {membres.length > 0 && (
            <ul aria-label="Code couleur de l'état du lien" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-texte-secondaire">
              {LEGENDE_LIEN.map((l) => (
                <li key={l.ton} className="flex items-center gap-1.5">
                  <span aria-hidden className={`inline-block size-3 rounded-full ${PUCE_LIEN[l.ton]}`} />
                  {l.texte}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4">
            <Tableau
              palier={PALIER_TABLEAU}
              entetes={[
                // La colonne des cases n'a pas d'intitulé à montrer — la case maîtresse, au-dessus,
                // nomme déjà ce qu'elle emporte. Mais un lecteur d'écran annonce les colonnes : elle
                // porte donc son nom, invisible.
                <span key="selection" className="sr-only">
                  Sélection
                </span>,
                "Nom",
                "Email",
                "État du lien",
                <span key="actions" className="sr-only">
                  Actions
                </span>,
              ]}
              vide={membres.length === 0 && <p className="p-4 text-texte-secondaire">Aucun membre trouvé.</p>}
            >
              {membres.map((m, rang) => {
                const jamaisOuvert = !aDejaOuvertUnLien.has(m.id);
                // Un lien encore valable existe-t-il pour la période active ? (détermine « Envoyer » ou « Renvoyer »)
                const lienEnCours = aUnLienEnCours.has(m.id);
                const aUnEmail = Boolean(m.email);
                // Envoyer un lien à un compte désactivé, au compte du portail ou à quelqu'un sans adresse
                // n'aurait aucun sens : pas de bouton d'envoi (on propose de saisir l'adresse à la place)
                const peutRecevoirLien = peutEnvoyerLien && periodeLien !== null && m.actif && !estCompteDeService(m) && aUnEmail;
                const peutModifierEmail = canEditUser(acteur, m) && !estCompteDeService(m);
                const peutChangerActivation = peutActiver && canEditUser(acteur, m) && acteur.id !== m.id;
                // Le rôle de base se règle ici, y compris sur sa propre ligne (voir `roleReglable`) ;
                // seul le compte du portail en est exclu. La **case à cocher**, elle, suit `reglable`,
                // qui refuse en plus son propre compte : les gestes de masse portent exactement sur les
                // comptes que la ligne sait traiter, sinon une case promettrait un geste refusé.
                const peutChangerRole = roleReglable(m);
                /*
                 * **Le bureau ne se donne pas ici** : nommer ou retirer un administrateur est un geste
                 * de « Comptes admin » et de nulle part ailleurs. La ligne ne fait que le montrer
                 * (pastille « admin »).
                 */
                /*
                 * **Les gestes qui manquaient à la ligne** : on les trouvait sur la fiche, ou en
                 * cochant une seule case. Mêmes verrous que leurs actions, et pas un bouton de plus
                 * que ce qui peut aboutir.
                 * - « Révoquer le lien » : seulement quand la colonne dit qu'un lien vit encore ;
                 * - « Envoyer l'invitation » : seulement à qui n'est **jamais entré** (`dejaEntre`),
                 *   avec une adresse et un compte actif — il n'efface rien ;
                 * - « Réinitialiser les accès » : seulement à qui **est déjà entré**, et pas sur sa
                 *   propre ligne — il déconnecterait celui qui appuie ;
                 * - « Supprimer le compte » : `members.delete`, pas soi-même, pas le portail.
                 *
                 * **Une seule couleur d'alerte dans ce volet : celle de « Supprimer le compte ».**
                 * Révoquer, réinitialiser, retirer l'adresse étaient rouges et « Réactiver » vert : la
                 * couleur ne distinguait plus rien. Elle est gardée pour le seul geste qui efface sans
                 * retour — comme dans la barre de sélection. Les confirmations, elles, restent.
                 */
                const peutRevoquerLien = peutEnvoyerLien && periodeLien !== null && lienEnCours && !estCompteDeService(m) && canEditUser(acteur, m);
                const peutInviterLigne = peutRecevoirLien && canEditUser(acteur, m) && !dejaEntre(m);
                const peutReinitialiserLigne = peutReinitialiser && reglable(m) && dejaEntre(m);
                const peutSupprimerLigne = peutSupprimer && reglable(m);
                const aDesGestes =
                  peutRecevoirLien ||
                  peutRevoquerLien ||
                  peutInviterLigne ||
                  peutReinitialiserLigne ||
                  peutChangerActivation ||
                  peutModifierEmail ||
                  peutChangerRole ||
                  peutSupprimerLigne;
                const nomComplet = `${m.prenom} ${m.nom}`;
                const actionsLigne: Partial<Record<GesteFiche, () => Promise<unknown>>> = {
                  ...(periodeLien && {
                    renvoyer: envoyerLienMembre.bind(null, m.id, periodeLien.id, retour),
                    revoquer: revoquerLienMembre.bind(null, m.id, periodeLien.id, retour),
                    inviter: envoyerInvitationMembre.bind(null, m.id, periodeLien.id, retour),
                  }),
                  reinitialiser: reinitialiserAccesMembre.bind(null, m.id, retour),
                  desactiver: definirActif.bind(null, m.id, false, retour),
                  reactiver: definirActif.bind(null, m.id, true, retour),
                  supprimer: supprimerMembre.bind(null, m.id, retour),
                };
                const gestesLigne: GestePret[] = gestesFiche(
                  {
                    prenom: m.prenom,
                    nom: m.nom,
                    actif: m.actif,
                    aUnEmail,
                    dejaEntre: dejaEntre(m),
                    recoitInvitation: recoitInvitation(m),
                    estAdmin: m.estAdmin,
                    reponses: m._count.attendances,
                    aEffacer: [m.passwordHash && "le mot de passe", m.totpActiveAt && "la double authentification et les codes de secours", lienEnCours && "les liens en cours"].filter(
                      (x): x is string => Boolean(x),
                    ),
                    periodeLien,
                    lienEnCours,
                  },
                  // Les verrous des boutons qu'ils remplacent, à l'identique.
                  {
                    renvoyer: peutRecevoirLien,
                    revoquer: peutRevoquerLien,
                    inviter: peutInviterLigne,
                    reinitialiser: peutReinitialiserLigne,
                    activer: peutChangerActivation,
                    supprimer: peutSupprimerLigne,
                  },
                  // Les questions que ce volet posait déjà.
                  {
                    reinitialiser: texteConfirmationReinitialisationUnitaire(nomComplet, recoitInvitation(m)),
                    desactiver: `Désactiver le compte de ${nomComplet} ? Son lien personnel cessera de fonctionner et il ne recevra plus d'email.`,
                    reactiver: undefined,
                    supprimer: `Supprimer définitivement ${nomComplet} et tout son historique ?${
                      m._count.attendances > 0
                        ? ` ${m._count.attendances} réponse${m._count.attendances > 1 ? "s" : ""} de présence ser${m._count.attendances > 1 ? "ont perdues" : "a perdue"}.`
                        : ""
                    }`,
                  },
                ).flatMap((g) => {
                  const action = actionsLigne[g.geste];
                  return action ? [{ ...g, action }] : [];
                });
                const periodesEnCours = m.periodes.filter((p) => p.period.statut !== "CLOSE");
                /**
                 * **L'état du lien personnel, qui devient une colonne**. Les cinq booléens sont
                 * ceux que la ligne connaît déjà — deux agrégats sur les seules lignes affichées,
                 * et le mot de passe qui dit si « jamais ouvert » est un problème. La règle vit
                 * dans `etat-lien.ts`, hors du JSX : la colonne et son infobulle disent la même
                 * chose que le bouton d'envoi de la même ligne, et ça se teste.
                 */
                const etatLien = etatDuLien({
                  actif: m.actif,
                  aUnEmail,
                  aUnMotDePasse: Boolean(m.passwordHash),
                  dejaOuvert: !jamaisOuvert,
                  lienEnCours,
                  lienEnvoye: aRecuUnLien.has(m.id),
                  periodeDeLien: periodeLien !== null,
                });
                // Une lettre de rangement quand elle change : c'est ce qui permet de sauter à « M »
                // dans une liste de cinquante lignes sans la lire en entier.
                const lettre = listeLongue && (rang === 0 || initiale(membres[rang - 1]) !== initiale(m)) ? initiale(m) : null;
                return (
                  <Fragment key={m.id}>
                    {lettre && (
                      <Ligne palier={PALIER_TABLEAU} className="bg-surface-douce">
                        <Cellule palier={PALIER_TABLEAU} colSpan={5} className="px-4 py-1 text-sm font-bold tracking-wide text-texte-secondaire">
                          {/* Repère visuel seulement : les noms qui suivent se lisent déjà à voix
                              haute, une lettre isolée n'apprendrait rien à un lecteur d'écran. */}
                          <span aria-hidden>{lettre}</span>
                        </Cellule>
                      </Ligne>
                    )}
                    {/*
                      **Une ligne, deux niveaux : ce qu'on lit, puis ce qu'on déplie.** Chaque personne
                      était un pavé d'environ 250 px — nom, rôle, « Modifier l'email », « Renvoyer le
                      lien », « Désactiver », l'adresse et les périodes — soit près de 16 000 px de
                      défilement sur téléphone avant le bouton « Afficher les autres ». Ne reste sur la
                      ligne que ce qu'on vient y lire : le nom, ce qui cloche (désactivé), l'adresse,
                      **l'état du lien** et le volet des gestes.
                    */}
                    {/* **La fiche de téléphone est une grille de trois lignes, le tableau garde ses
                        cinq colonnes — et c'est le même arbre**.

                        `Tableau` empile ses cellules en mode fiche : cinq cellules, donc cinq
                        lignes, et la fiche d'une personne passait de 88 à 180 px (mesuré : la page
                        de 390 px gagnait 1 092 px, l'inverse de ce qu'on vient faire). Cette grille
                        remet chaque cellule **là où elle était** : la case et le nom sur la
                        première ligne avec « Gérer » au bout, l'adresse en dessous, et l'état du
                        lien — la seule information nouvelle — sur sa propre ligne. Trois lignes,
                        aucune cellule dupliquée, aucun affichage masqué.

                        `grid` et `block` règlent tous deux `display` : c'est `grid` qui gagne
                        (Tailwind émet les classes dans cet ordre), et `lg:table-row` gagne sur les
                        deux, étant dans une requête de média. À partir de 1 024 px, les propriétés
                        de grille des cellules ne veulent plus rien dire pour un `table-cell` : rien
                        à défaire.

                        **Deux réglages posés sur la ligne, et non sur ses cinq cellules** — une
                        décision de densité se lit d'un endroit. Ils passent par `[&>td]:…` parce
                        que **deux utilitaires de la même propriété ne se départagent pas par
                        l'ordre dans l'attribut `class`** mais par l'ordre dans la feuille engendrée
                        : un `px-0` passé en `className` à une cellule qui porte déjà `px-3` **ne
                        gagne pas** (mesuré : la colonne de la case faisait 72 px au lieu de 48, et
                        le nom s'en trouvait replié sur deux lignes à 390 px). Un sélecteur
                        d'enfant, lui, est plus spécifique et tranche à coup sûr.

                        - **`[&>td]:px-0 lg:[&>td]:px-3`** : en mode fiche, l'écart entre colonnes
                        est donné par la grille (`gap-x-2`), pas par le rembourrage des cellules.
                        Les 24 px que chaque cellule ajoutait de son côté étaient pris sur la
                        largeur du nom — le seul endroit de la fiche où il n'y a pas de place à
                        perdre ; - **`lg:[&>td]:py-1`** : les cellules de `Tableau` portent 10 px de
                        haut et de bas, ce qui convient à un tableau de texte. Ici chaque ligne
                        porte déjà **deux cibles tactiles de 48 px** (la case, le nom), qui donnent
                        à elles seules sa hauteur : ces 10 px s'ajoutaient à du blanc déjà payé — 68
                        px par personne au lieu de 56, soit 144 px de défilement pour douze
                        personnes, et c'est exactement le reproche de Delta (« 227 px par personne,
                        dont la moitié de blanc »).

                        **L'adresse et l'état du lien prennent les trois colonnes** en mode fiche,
                        comme l'adresse le faisait hier (`basis-full`, au bord gauche de la fiche) :
                        rangés sous le seul nom, ils perdaient 76 px au profit de la colonne du
                        bouton, et l'adresse revenait à la ligne — une information de plus affichée
                        sur deux lignes au lieu d'une. */}
                    <Ligne
                      palier={PALIER_TABLEAU}
                      className={`group/ligne grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 [&>td]:px-0 lg:[&>td]:px-3 lg:[&>td]:py-1 tel:relative ${LIGNE_COCHEE} ${
                        m.actif ? "" : "text-texte-secondaire"
                      }`}
                    >
                      {/* Première case de la grille, et première colonne du tableau : le carré de
                          48 px reste collé au nom qu'il désigne, sur téléphone comme sur PC. */}
                      <Cellule palier={PALIER_TABLEAU} className="col-start-1 row-start-1">
                        {/* `reglable` et non `roleReglable` : le lot porte aussi la désactivation et la
                            suppression, et celles-là enferment dehors — on n'agit pas sur son propre
                            compte. Le commentaire de `roleReglable` l'annonçait depuis le 01/10, le
                            code rendait la case (relecture adverse du 02/10). Inatteignable
                            aujourd'hui — seul le compte du portail peut s'élever, et il est hors de
                            l'annuaire —, mais le jour où un second administrateur se donne un mot de
                            passe, sa propre ligne recevait une case que `lotCoche` filtre ensuite :
                            le lot partait **silencieusement raccourci**. */}
                        {reglable(m) && <CaseMembre id={m.id} nom={`${m.prenom} ${m.nom}`} />}
                      </Cellule>
                      <Cellule palier={PALIER_TABLEAU} className="col-start-2 row-start-1 font-semibold">
                        {/* Le nom et ses pastilles sur une même ligne, qui se replie si besoin : ce
                            sont deux lectures d'une seule chose (« qui », et « à quel titre »). */}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {/* **Au téléphone, toute la ligne mène à la fiche** : le lien s'étend à la
                              ligne entière (`after:inset-0`). Sauf quand la ligne porte sa case — la
                              sélection multiple est allumée : toucher la ligne la coche alors
                              (`ZoneCochable`), et seul le nom reste le lien de la fiche. */}
                          <Link
                            href={`/admin/membres/${m.id}`}
                            className="inline-flex min-h-12 min-w-0 items-center gap-2 tel:after:absolute tel:after:inset-0 tel:after:rounded-xl tel:group-has-[[data-case-selection]]/ligne:after:hidden"
                          >
                            <PastillePersonne id={m.id} couleur={m.couleur} />
                            {/* **Plus de coupe par trois points** : le nom a sa colonne maintenant, et
                                un nom coupé est une information perdue (`CLAUDE.md`). Il revient à la
                                ligne s'il le faut. */}
                            <span>
                              {m.prenom} {m.nom}
                            </span>
                          </Link>
                          {/*
                            **Deux pastilles plutôt qu'une**. Il n'y en avait qu'une, et elle
                            ne pouvait pas dire ce que le nouveau modèle rend possible : une personne est
                            **instructeur ET du bureau** — le cas le plus courant dans une petite
                            association, et toute la raison du changement. L'ancienne écriture
                            (`m.role === "ADMIN" ? … : …`) aurait d'ailleurs cessé de dire quoi que ce soit
                            du bureau : `role` ne vaut plus jamais `"ADMIN"`, un administrateur se serait
                            donc affiché « Membre », sans un mot de ses droits.

                            L'ordre suit celui des deux questions : le rôle de base d'abord (ce que la
                            personne fait au club), le bureau ensuite (ce qu'elle administre). Le bureau
                            garde le bleu de la charte — c'est le droit le plus large —, le rôle garde son
                            ocre, et un membre sans rien n'a aucune pastille : la ligne reste lisible.
                          */}
                          {m.role !== "MEMBRE" && <Pastille ton="ocre">{ROLE_LABELS[m.role as Role]}</Pastille>}
                          {m.estAdmin && <Pastille ton="primaire">{LIBELLE_BUREAU}</Pastille>}
                          {m.estBureau && <Pastille ton="vert">{LIBELLE_GROUPE_BUREAU}</Pastille>}
                          {!m.actif && <Pastille ton="rouge">désactivé</Pastille>}
                          {/* **La pastille du lien n'est plus ici** : elle est devenue la colonne
                              « État du lien », avec les trois autres états que seul le volet
                              disait. Une même information à deux endroits finit par en dire deux
                              choses différentes. */}
                        </span>
                      </Cellule>
                      {/*
                        **L'intitulé est là, mais il ne prend pas de place.** En mode fiche, `Tableau`
                        écrit l'intitulé devant la valeur (`label`) : « Email » et « État du lien »
                        pousseraient l'adresse à la ligne sur 390 px, et cette fiche n'en portait pas
                        hier. Ils sont donc posés **dans** la valeur, en `sr-only` : un lecteur d'écran
                        n'a pas l'en-tête de colonne sous les yeux, lui, et l'écran reste celui
                        d'avant. `lg:hidden` les retire dès que l'en-tête du tableau existe — sans quoi
                        la cellule serait annoncée deux fois.

                        Et ils sont dans la valeur plutôt que dans `label` pour une seconde raison : une
                        cellule de `Tableau` est un `flex justify-between`, donc **un seul enfant se
                        range à gauche** quand deux se repoussent aux deux bords. C'est ce qui garde
                        l'adresse et la pastille alignées sur le nom, comme hier.
                      */}
                      {/* Au téléphone, l'adresse part dans la fiche : une ligne par personne. */}
                      <Cellule palier={PALIER_TABLEAU} className="col-span-3 col-start-1 row-start-2 text-sm text-texte-secondaire tel:hidden">
                        <span className="sr-only lg:hidden">Email : </span>
                        {/* Pas de points de suspension : une adresse coupée par trois points ne se
                            recopie pas, et c'est l'adresse qu'on vient vérifier ici. Elle revient à
                            la ligne après « @ » (`AdresseEmail`). */}
                        {m.email ? <AdresseEmail email={m.email} /> : "sans email"}
                      </Cellule>
                      {/*
                        **L'état du lien, en colonne** (« l'état du lien devient une
                        colonne, donc comparable d'un coup d'œil »), en code couleur : vert = entre,
                        ocre = lien envoyé pas encore ouvert, rouge = ne peut pas entrer, neutre =
                        hors jeu. L'infobulle porte la phrase entière et le geste (`etat-lien.ts`).
                      */}
                      {/* Au téléphone, l'état du lien remonte sous le nom, en petit : la seule
                          seconde ligne de la personne. */}
                      <Cellule
                        palier={PALIER_TABLEAU}
                        title={etatLien.detail}
                        className="col-span-3 col-start-1 row-start-3 text-sm lg:whitespace-nowrap tel:col-span-1 tel:col-start-2 tel:row-start-2 tel:-mt-2"
                      >
                        <span className="sr-only lg:hidden">État du lien : </span>
                        <Pastille ton={etatLien.ton}>{etatLien.libelle}</Pastille>
                      </Cellule>
                      {/* « Gérer » retrouve le bout de la première ligne, là où le bureau l'a appris
                          (il y était en `ml-auto` avant le tableau), et la dernière colonne sur PC. */}
                      <Cellule palier={PALIER_TABLEAU} className="col-start-3 row-start-1">
                        {/* Au téléphone, plus de « Gérer » : la ligne entière ouvre la fiche, et le
                            chevron le dit. Le volet reste celui de l'ordinateur et de la tablette. */}
                        <span aria-hidden className="text-texte-secondaire ordi:hidden">
                          <Icone nom="fleche" taille={20} />
                        </span>
                        {aDesGestes && (
                          <div className="flex lg:justify-end tel:hidden">
                            {/* Repli natif (<details>) : accessible au clavier, ouvrable sans script, et
                                un seul ouvert à la fois dans la liste (attribut `name`). */}
                            <Volet libelle="Gérer" libelleOuvert="Fermer" titre={`${m.prenom} ${m.nom}`} largeur="sm:w-80" groupe="membre">
                              <div className="flex flex-col gap-3">
                                <p className="text-sm text-texte-secondaire">
                                  {m.email ? <AdresseEmail email={m.email} /> : "Sans adresse email"}
                                  {periodesEnCours.length > 0 && <>&nbsp;· {periodesEnCours.map((p) => p.period.nom).join(", ")}</>}
                                  {/* **L'état du lien n'est plus répété ici** : il a sa colonne, et
                                      le volet s'ouvre depuis la ligne qui la porte. Sur téléphone,
                                      où le panneau couvre la ligne, l'adresse et les périodes
                                      restent — ce sont elles qui disparaissent derrière le rideau. */}
                                </p>
                                {/* La liste déroulante du **rôle de base** — membre ↔ instructeur,
                                    en un geste, et elle enregistre au choix : son pire effet se
                                    défait du même geste. « Administrateur » n'y figure pas parce que
                                    ce n'est plus un rôle, et le bureau ne se donne pas depuis
                                    l'annuaire : c'est l'affaire de « Comptes admin ». */}
                                {peutChangerRole && <SelecteurRole userId={m.id} role={m.role} nom={`${m.prenom} ${m.nom}`} />}
                                {/* Le groupe Bureau de l'association : un supplément, comme l'administration,
                                    mais qui, lui, se donne ici (mêmes verrous que le rôle de base). */}
                                {peutChangerRole && <CaseGroupeBureau userId={m.id} membre={m.estBureau} nom={`${m.prenom} ${m.nom}`} />}
                                {peutModifierEmail && (
                                  <FormulaireAction
                                    action={definirEmailMembre.bind(null, m.id, retour)}
                                    bouton={aUnEmail ? "Enregistrer l'email" : "Ajouter son email"}
                                    variante="secondaire"
                                    enCours="Enregistrement…"
                                  >
                                    <Champ
                                      label={`Email de ${m.prenom} ${m.nom}`}
                                      name="email"
                                      id={`email-${m.id}`}
                                      type="email"
                                      defaultValue={m.email ?? ""}
                                      autoComplete="off"
                                      placeholder="prenom@exemple.fr"
                                      aide="Sans adresse : aucun lien personnel, l'équipe coche sa présence à sa place."
                                    />
                                  </FormulaireAction>
                                )}
                                {peutModifierEmail && aUnEmail && (
                                  <FormulaireAction
                                    action={definirEmailMembre.bind(null, m.id, retour)}
                                    bouton={
                                      <>
                                        <Icone nom="alerte" taille={18} />
                                        Retirer l&apos;adresse
                                      </>
                                    }
                                    variante="danger"
                                    enCours="Retrait…"
                                    confirmation={`Retirer l'adresse de ${m.prenom} ${m.nom} ? Plus aucun lien personnel ne pourra lui être envoyé : l'équipe cochera sa présence à sa place.`}
                                  >
                                    <input type="hidden" name="email" value="" />
                                  </FormulaireAction>
                                )}
                                {/* **« Que veux-tu faire ? », comme sur la fiche** : les gestes qui
                                    s'appliquent à cette personne et à eux seuls (lien, invitation,
                                    remise à zéro, désactiver ou réactiver, supprimer), expliqués, un
                                    seul bouton — rouge pour révoquer, réinitialiser, supprimer — et les
                                    confirmations que ce volet posait déjà. Mêmes mots et mêmes
                                    règles que la fiche (`gestes-fiche.ts`). */}
                                {gestesLigne.length > 0 && <GestesProposes id={`geste-ligne-${m.id}`} gestes={gestesLigne} />}
                                <LienBouton href={`/admin/membres/${m.id}`} variante="discret" taille="petite" pleineLargeur enCours>
                                  Ouvrir la fiche
                                </LienBouton>
                              </div>
                            </Volet>
                          </div>
                        )}
                      </Cellule>
                    </Ligne>
                  </Fragment>
                );
              })}
              {/* Pas de lien ni de compteur tant que tout tient : un club de douze voit sa liste
                  entière, comme avant. Au-delà, le compteur dit où l'on en est dans la même grammaire
                  que les listes dévoilées par tranches — mais sans `aria-live` : ici l'appui **change
                  de page**, et un lecteur d'écran annonce l'écran qui arrive. */}
              {total > PAR_PAGE && (
                <Ligne palier={PALIER_TABLEAU}>
                  <Cellule palier={PALIER_TABLEAU} colSpan={5} className="p-3">
                    {/* Le pied tient toute la largeur (`colSpan`) : ce n'est pas une personne, c'est
                        l'état de la liste. En mode fiche, c'est déjà le cas sans rien demander. */}
                    <span className="flex flex-wrap items-center gap-2">
                  {restants > 0 && (
                    <LienBouton href={lien(true)} variante="secondaire" taille="petite" className="min-h-12 flex-1 basis-48" enCours scroll={false}>
                      <Icone nom="chevronBas" />
                      {libelleAfficher(restants, "autres comptes")}
                    </LienBouton>
                  )}
                  {tout && (
                    <LienBouton href={lien(false)} variante="secondaire" taille="petite" className="min-h-12 flex-1 basis-32" enCours scroll={false}>
                      <Icone nom="chevronHaut" />
                      {LIBELLE_REPLIER}
                    </LienBouton>
                  )}
                  <p className="basis-full text-center text-sm tabular-nums text-texte-secondaire">{libelleCompteur(membres.length, total)}</p>
                    </span>
                  </Cellule>
                </Ligne>
              )}
            </Tableau>
          </div>
        </ZoneSelection>
      </Carte>

      {/* Sur téléphone, ces deux cartes vivent dans le volet « + Ajouter » (en tête d'écran). */}
      {peutCreer && (
        <HorsTelephone>
          <div className="grid gap-5 lg:grid-cols-2">
            {/* **« Ajouter un membre »**. Le bouton suit le titre — un formulaire qui s'appelle
                « Ajouter un membre » et dont le bouton dit « Ajouter la personne » fait douter qu'ils
                parlent de la même chose. Le mot « personne » n'est pas remplacé ailleurs pour autant
                : il garde son sens partout où il désigne un être humain par opposition à un compte
                (« Sélectionner les 7 personnes », « agir sur plusieurs personnes à la fois »). */}
            <Carte titre="Ajouter un membre" className="scroll-mt-20">
              <div id="ajouter" />
              {formulaireAjout}
            </Carte>
            <Carte titre="Importer un fichier CSV">{importCsv}</Carte>
          </div>
        </HorsTelephone>
      )}

    </div>
  );
}
