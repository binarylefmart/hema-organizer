"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { envoyerMessageBureau } from "@/actions/bureau";
import {
  ABSENCE_JOURS,
  CANAUX_SALON,
  CATEGORIES_MESSAGE,
  CIBLES_MESSAGE,
  LIBELLES_CATEGORIE,
  type CategorieMessage,
  LIBELLES_CANAL_BUREAU,
  LIBELLES_CIBLE,
  correspond,
  libelleTaille,
  type CanalBureau,
  type CibleMessage,
} from "@/lib/bureau-documents";
import { SEUIL_RECHERCHE } from "@/components/ui/liste-deroulante";
import {
  DOCUMENTS_BUREAU_ACCEPT,
  DOCUMENTS_BUREAU_FORMATS_LIBELLE,
  DOCUMENTS_BUREAU_MAX,
  DOCUMENTS_BUREAU_TAILLE_MAX,
  DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE,
  MESSAGE_BUREAU_CORPS_MAX,
  MESSAGE_BUREAU_TITRE_MAX,
} from "@/lib/constants";
import type { FormState } from "@/lib/form";
import { Alerte } from "@/components/ui/Alerte";
import { Bouton } from "@/components/ui/Bouton";
import { Case, Champ } from "@/components/ui/Champ";
import { ChampListe } from "@/components/ui/ChampListe";
import { Icone } from "@/components/ui/Icone";
import { ZoneTexte } from "@/components/ui/ZoneTexte";
import type { ReglagesReunion } from "@/lib/reunions-regles";
import { ChampsReunion, type LieuChoix } from "./EtapeReunion";

export type PersonneChoix = { id: string; nom: string; instructeur: boolean; bureau: boolean };

/**
 * **Écrire au club depuis le Bureau** : un titre, un message, des documents (facultatifs), à qui, et
 * « prévenir » (coché d'office).
 *
 * Le formulaire **ne se vide qu'après un envoi réussi** : il appelle l'action lui-même au lieu de
 * passer par l'attribut `action` du `<form>`, que React 19 réinitialise après chaque appel — une
 * erreur (un format refusé, un titre oublié) aurait fait perdre les fichiers choisis et la liste des
 * personnes.
 *
 * Les personnes se cochent **dans une liste à cases** (exception
 * assumée à la règle « une personne se choisit dans une liste déroulante » : ici on en choisit
 * plusieurs). Recherche au-delà de `SEUIL_RECHERCHE`, « Cocher les N affichées » (jamais « Tout »),
 * et les personnes cochées puis masquées par la recherche sont rappelées et partent quand même.
 *
 * Les **canaux** se cochent aussi : ceux que le club n'a pas configurés ou a coupés pour ce message
 * sont grisés avec leur raison ; Discord et Telegram ne s'offrent qu'à un message pour tout le monde.
 */
const DEFAUTS_LIVRES: DefautsFormulaire = { canaux: ["email", "push", "discord", "telegram"], reponses: false, accuse: false, reponsesPermises: true };

export type CanalPropose = { canal: CanalBureau; disponible: boolean; raison: string };

export type PeriodeChoix = { id: string; nom: string; nombre: number };

/** Ce que l'espace admin fait cocher d'office (*Espace admin → Bureau*). */
export type DefautsFormulaire = { canaux: CanalBureau[]; reponses: boolean; accuse: boolean; reponsesPermises: boolean };

/** Un brouillon (ou un envoi programmé) rechargé dans le formulaire pour être repris. */
export type BrouillonForm = {
  id: string;
  titre: string;
  corps: string;
  categorie: CategorieMessage;
  cible: CibleMessage;
  cibleParam: string;
  canaux: CanalBureau[];
  reponsesOuvertes: boolean;
  accuseDemande: boolean;
  destinataireIds: string[];
  documents: { id: string; nom: string; taille: number }[];
  /** BROUILLON ou PROGRAMME : décide des libellés des boutons */
  statut: string;
  /** Pour un envoi programmé : jour et heure, au fuseau du club */
  programmeJour: string;
  programmeHeure: string;
  /** Les réglages de la réunion gardés avec le brouillon */
  reunion: Partial<ReglagesReunion> | null;
  /** Un envoi programmé dont la réunion existe déjà (elle se règle sur sa page) */
  aDejaReunion: boolean;
};

export function FormulaireMessage({
  personnes,
  canaux,
  periodes,
  absents,
  brouillon = null,
  onReussite,
  defauts = DEFAUTS_LIVRES,
  lieux = [],
}: {
  /** Les lieux des cours, proposés pour la réunion */
  lieux?: readonly LieuChoix[];
  personnes: PersonneChoix[];
  canaux: CanalPropose[];
  periodes: PeriodeChoix[];
  /** Nombre d'absents, pour chaque durée proposée */
  absents: Record<number, number>;
  /** Le brouillon repris, ou `null` pour un message neuf. Le parent remonte le formulaire à chaque choix. */
  brouillon?: BrouillonForm | null;
  /** Après un enregistrement réussi : le parent garde le message et rend un formulaire vierge. */
  onReussite?: (succes: string) => void;
  defauts?: DefautsFormulaire;
}) {
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const champFichiers = useRef<HTMLInputElement>(null);
  const [cible, setCible] = useState<CibleMessage>(brouillon?.cible ?? "TOUS");
  const [choisis, setChoisis] = useState<string[]>(brouillon?.destinataireIds ?? []);
  const [gardes, setGardes] = useState<string[]>(brouillon?.documents.map((d) => d.id) ?? []);
  const [recherche, setRecherche] = useState("");
  const parDefaut = canaux.filter((c) => c.disponible && defauts.canaux.includes(c.canal)).map((c) => c.canal);
  const [canauxCoches, setCanauxCoches] = useState<CanalBureau[]>(brouillon ? brouillon.canaux : parDefaut);
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [etat, setEtat] = useState<FormState>({});
  const [enCours, demarrer] = useTransition();

  const [periode, setPeriode] = useState(brouillon?.cible === "PERIODE" && brouillon.cibleParam ? brouillon.cibleParam : (periodes[0]?.id ?? ""));
  const [absence, setAbsence] = useState(brouillon?.cible === "ABSENTS" && brouillon.cibleParam ? brouillon.cibleParam : "30");
  const [categorie, setCategorie] = useState<CategorieMessage>(brouillon?.categorie ?? "GENERAL");
  const [programmer, setProgrammer] = useState(Boolean(brouillon?.programmeJour));
  /*
   * **La réunion, en deuxième étape** (comme « Proposer un atelier ») : la case « Créer une réunion »
   * transforme « Envoyer » en « Suivant » ; l'étape 2 règle la réunion et porte les boutons qui
   * créent. Les deux étapes vivent dans le même formulaire : rien ne part avant la fin de la seconde.
   */
  const [avecReunion, setAvecReunion] = useState(Boolean(brouillon?.reunion) && !brouillon?.aDejaReunion);
  const [etape, setEtape] = useState<1 | 2>(1);
  const [titreSaisi, setTitreSaisi] = useState(brouillon?.titre ?? "");
  const documentsGardes = brouillon?.documents.filter((d) => gardes.includes(d.id)) ?? [];
  const nombre =
    cible === "TOUS"
      ? personnes.length
      : cible === "BUREAU"
        ? personnes.filter((p) => p.bureau).length
        : cible === "INSTRUCTEURS"
          ? personnes.filter((p) => p.instructeur).length
          : cible === "PERIODE"
            ? (periodes.find((p) => p.id === periode)?.nombre ?? 0)
            : cible === "ABSENTS"
              ? (absents[Number(absence)] ?? 0)
              : choisis.length;
  const total = fichiers.reduce((s, f) => s + f.size, 0) + documentsGardes.reduce((s, d) => s + d.taille, 0);
  const tropLourd = total > DOCUMENTS_BUREAU_TAILLE_MAX;
  const parId = useMemo(() => new Map(personnes.map((p) => [p.id, p])), [personnes]);
  const affichees = personnes.filter((p) => correspond(p.nom, recherche));
  const instructeurs = personnes.filter((p) => p.instructeur);
  const duBureau = personnes.filter((p) => p.bureau);
  const cacheesCochees = choisis.filter((id) => !affichees.some((p) => p.id === id));

  /** Coche ou décoche un groupe ; l'ordre reste celui de la liste, jamais celui des clics. */
  function cocher(groupe: readonly PersonneChoix[], coche: boolean) {
    const ids = new Set(groupe.map((p) => p.id));
    setChoisis((actuels) => {
      const suite = new Set(actuels);
      for (const id of ids) {
        if (coche) suite.add(id);
        else suite.delete(id);
      }
      return personnes.filter((p) => suite.has(p.id)).map((p) => p.id);
    });
  }

  function synchroniserChamp(liste: File[]) {
    // Le champ natif est la source de ce qui part : on le reconstruit pour qu'un « Retirer » compte.
    if (!champFichiers.current) return;
    const dt = new DataTransfer();
    for (const f of liste) dt.items.add(f);
    champFichiers.current.files = dt.files;
  }

  function ajouterFichiers(liste: FileList | null) {
    if (!liste) return;
    const suite = [...fichiers];
    for (const f of Array.from(liste)) {
      if (!suite.some((x) => x.name === f.name && x.size === f.size)) suite.push(f);
    }
    const bornee = suite.slice(0, DOCUMENTS_BUREAU_MAX);
    setFichiers(bornee);
    synchroniserChamp(bornee);
  }

  function retirerFichier(i: number) {
    const suite = fichiers.filter((_, j) => j !== i);
    setFichiers(suite);
    synchroniserChamp(suite);
  }

  function suivant() {
    const titre = (formulaire.current?.elements.namedItem("titre") as HTMLInputElement | null)?.value.trim() ?? "";
    if (!titre) {
      setEtat({ erreur: "Donne un titre au message : ce sera aussi celui de la réunion.", erreurs: { titre: "Donne un titre." } });
      return;
    }
    if (nombre === 0) {
      setEtat({ erreur: cible === "CHOIX" ? "Choisis au moins une personne : ce seront les convoqués." : "Personne à convoquer pour l'instant." });
      return;
    }
    setTitreSaisi(titre);
    setEtat({});
    setEtape(2);
    formulaire.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const bouton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const mode = bouton?.value ?? "publier";
    if (nombre === 0) {
      setEtat({
        erreur: cible === "CHOIX" ? "Choisis au moins une personne." : "Personne à qui envoyer ce message pour l'instant.",
      });
      return;
    }
    const gens = `${nombre} personne${nombre > 1 ? "s" : ""}`;
    if (mode === "reunion_seule" && !window.confirm(`Créer la réunion pour ${gens}, sans publier le message ? Personne ne sera prévenu.`)) return;
    if (mode === "publier" && !window.confirm(avecReunion ? `Envoyer ce message à ${gens} et créer la réunion ?` : `Envoyer ce message à ${gens} ?`)) return;
    if (
      mode === "programmer" &&
      !window.confirm(`Programmer ce message pour ${nombre} personne${nombre > 1 ? "s" : ""} (le compte sera refait au moment de l'envoi) ?`)
    )
      return;
    const fd = new FormData(form);
    fd.set("mode", mode);
    setEtat({});
    demarrer(async () => {
      try {
        const res = await envoyerMessageBureau({}, fd);
        setEtat(res);
        // Une erreur sur le message ramène à l'étape 1 ; une erreur sur la réunion laisse à l'étape 2.
        if (res.erreurs && (res.erreurs.titre || res.erreurs.corps || res.erreurs.programmeJour)) setEtape(1);
        if (res.succes && onReussite) {
          onReussite(res.succes);
          router.refresh();
        } else if (res.succes) {
          form.reset();
          setFichiers([]);
          setChoisis([]);
          setRecherche("");
          setCanauxCoches(parDefaut);
          setCible("TOUS");
          setCategorie("GENERAL");
          setProgrammer(false);
          setAvecReunion(false);
          setEtape(1);
          router.refresh();
        }
      } catch {
        setEtat({
          erreur: "L'envoi n'a pas abouti (connexion, ou documents trop lourds). Réessaie.",
        });
      }
    });
  }

  return (
    <form ref={formulaire} onSubmit={envoyer} className="flex scroll-mt-28 flex-col gap-4" noValidate>
      {brouillon && <input type="hidden" name="brouillonId" value={brouillon.id} />}
      {avecReunion && (
        <div className="flex flex-col gap-2">
          <p className="text-base font-semibold text-texte-secondaire" aria-live="polite">
            Étape {etape} sur 2
          </p>
          <div className="flex gap-1.5" aria-hidden="true">
            <span className="h-2 flex-1 rounded-full bg-primaire" />
            <span className={`h-2 flex-1 rounded-full ${etape === 2 ? "bg-primaire" : "bg-bordure"}`} />
          </div>
        </div>
      )}
      <div hidden={avecReunion && etape === 2} className="flex flex-col gap-4">
      <Rubrique numero={1} titre="Le message">
        <Champ
          label="Titre"
          name="titre"
          onChange={(ev) => setTitreSaisi(ev.currentTarget.value)}
          defaultValue={brouillon?.titre}
          required
          maxLength={MESSAGE_BUREAU_TITRE_MAX}
          erreur={etat.erreurs?.titre}
          placeholder="Ex. : Compte rendu de l'assemblée générale"
        />
        <ZoneTexte
          label="Message"
          name="corps"
          defaultValue={brouillon?.corps}
          maxLength={MESSAGE_BUREAU_CORPS_MAX}
          erreur={etat.erreurs?.corps}
          aide="Facultatif si tu joins des documents."
          rows={5}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="bureau-documents" className="font-semibold">
            Documents <span className="font-normal text-texte-secondaire">(facultatif)</span>
          </label>
          <input
            ref={champFichiers}
            id="bureau-documents"
            name="documents"
            type="file"
            multiple
            accept={DOCUMENTS_BUREAU_ACCEPT}
            onChange={(e) => ajouterFichiers(e.currentTarget.files)}
            className="rounded-xl border-2 border-dashed border-bordure bg-surface px-4 py-3 text-base file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-primaire file:px-4 file:font-semibold file:text-primaire-texte"
          />
          <p className="text-sm text-texte-secondaire">
            {DOCUMENTS_BUREAU_FORMATS_LIBELLE} — {DOCUMENTS_BUREAU_MAX} documents et {DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE} au plus. Plus gros : passe par le
            Drive du club.
          </p>
          {documentsGardes.length > 0 && (
            <ul className="flex flex-col gap-2" aria-label="Documents déjà joints">
              {documentsGardes.map((d) => (
                <li key={d.id} className="flex items-center gap-3 rounded-xl bg-surface-douce px-3 py-2">
                  <input type="hidden" name="garderDocument" value={d.id} />
                  <Icone nom="livre" taille={20} className="shrink-0 text-texte-secondaire" />
                  <span className="min-w-0 flex-1 truncate">{d.nom}</span>
                  <span className="shrink-0 text-sm text-texte-secondaire">{libelleTaille(d.taille)}</span>
                  <Bouton type="button" variante="danger" taille="petite" onClick={() => setGardes((g) => g.filter((x) => x !== d.id))}>
                    <Icone nom="alerte" taille={16} />
                    Retirer
                  </Bouton>
                </li>
              ))}
            </ul>
          )}
          {fichiers.length > 0 && (
            <ul className="flex flex-col gap-2">
              {fichiers.map((f, i) => (
                <li key={`${f.name}-${f.size}`} className="flex items-center gap-3 rounded-xl bg-surface-douce px-3 py-2">
                  <Icone nom="livre" taille={20} className="shrink-0 text-texte-secondaire" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 text-sm text-texte-secondaire">{libelleTaille(f.size)}</span>
                  <Bouton type="button" variante="danger" taille="petite" onClick={() => retirerFichier(i)}>
                    <Icone nom="alerte" taille={16} />
                    Retirer
                  </Bouton>
                </li>
              ))}
            </ul>
          )}
          {tropLourd && (
            <p className="text-sm font-semibold text-rouge">Ces documents dépassent {DOCUMENTS_BUREAU_TAILLE_MAX_LIBELLE} à eux tous : retire-en un.</p>
          )}
        </div>

        <ChampListe
          label="Catégorie"
          name="categorie"
          id="bureau-categorie"
          valeur={categorie}
          onChange={(v) => setCategorie(v as CategorieMessage)}
          entrees={CATEGORIES_MESSAGE.map((c) => ({ valeur: c, libelle: LIBELLES_CATEGORIE[c] }))}
          aide="Elle range le message et ses documents dans l'onglet « Documents »."
        />
      </Rubrique>

      <Rubrique numero={2} titre="Destinataires">
        <ChampListe
          label="À qui ?"
          name="cible"
          id="bureau-cible"
          valeur={cible}
          onChange={(v) => setCible(v as CibleMessage)}
          entrees={CIBLES_MESSAGE.map((c) => ({
            valeur: c,
            libelle: LIBELLES_CIBLE[c],
          }))}
          aide={cible === "CHOIX" || cible === "PERIODE" || cible === "ABSENTS" ? undefined : `${nombre} personne${nombre > 1 ? "s" : ""}.`}
        />

        {cible === "PERIODE" && (
          <ChampListe
            label="Quelle période ?"
            name="periode"
            id="bureau-periode"
            valeur={periode}
            onChange={setPeriode}
            entrees={periodes.map((p) => ({ valeur: p.id, libelle: `${p.nom} (${p.nombre})` }))}
            aide={`${nombre} personne${nombre > 1 ? "s" : ""}.`}
          />
        )}
        {cible === "ABSENTS" && (
          <ChampListe
            label="Pas venus depuis…"
            name="absence"
            id="bureau-absence"
            valeur={absence}
            onChange={setAbsence}
            entrees={ABSENCE_JOURS.map((j) => ({ valeur: String(j), libelle: `${j} jours (${absents[j] ?? 0})` }))}
            aide={`${nombre} personne${nombre > 1 ? "s" : ""} invitée${nombre > 1 ? "s" : ""} sur la période en cours, sans aucun « Présent » sur les cours de ces jours-là.`}
          />
        )}

        {cible === "CHOIX" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">Personnes</legend>
            {personnes.length > SEUIL_RECHERCHE && (
              <Champ
                label="Chercher une personne"
                name="recherchePersonne"
                id="bureau-recherche"
                type="search"
                value={recherche}
                onChange={(e) => setRecherche(e.currentTarget.value)}
                form="__aucun"
                autoComplete="off"
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Bouton type="button" variante="secondaire" taille="petite" onClick={() => cocher(affichees, true)} disabled={affichees.length === 0}>
                {recherche.trim() ? `Cocher les ${affichees.length} résultats` : `Cocher les ${affichees.length} personnes affichées`}
              </Bouton>
              <Bouton type="button" variante="secondaire" taille="petite" onClick={() => cocher(instructeurs, true)} disabled={instructeurs.length === 0}>
                Cocher les instructeurs
              </Bouton>
              <Bouton type="button" variante="secondaire" taille="petite" onClick={() => cocher(duBureau, true)} disabled={duBureau.length === 0}>
                Cocher le bureau
              </Bouton>
              {choisis.length > 0 && (
                <Bouton type="button" variante="discret" taille="petite" onClick={() => setChoisis([])}>
                  ✕ Vider la sélection
                </Bouton>
              )}
            </div>
            <p className="text-sm text-texte-secondaire" aria-live="polite">
              {choisis.length === 0
                ? "Personne de cochée pour l'instant."
                : `${choisis.length} personne${choisis.length > 1 ? "s" : ""} cochée${choisis.length > 1 ? "s" : ""}.`}
            </p>
            <ul className="flex max-h-96 flex-col divide-y divide-bordure/60 overflow-y-auto rounded-xl border border-bordure bg-surface">
              {affichees.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      name="destinataire"
                      value={p.id}
                      checked={choisis.includes(p.id)}
                      onChange={(e) => cocher([p], e.currentTarget.checked)}
                      className="size-6 shrink-0 accent-primaire"
                    />
                    <span className="min-w-0 flex-1 truncate">{p.nom}</span>
                    {(p.bureau || p.instructeur) && (
                      <span className="shrink-0 text-sm text-texte-secondaire">
                        {[p.bureau && "bureau", p.instructeur && "instructeur"].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </label>
                </li>
              ))}
              {affichees.length === 0 && <li className="px-3 py-3 text-texte-secondaire">Aucune personne ne correspond.</li>}
            </ul>
            {/* Une personne cochée puis cachée par la recherche part quand même : elle est rappelée ici. */}
            {cacheesCochees.map((id) => (
              <input key={id} type="hidden" name="destinataire" value={id} />
            ))}
            {cacheesCochees.length > 0 && (
              <p className="text-sm text-texte-secondaire">
                Dont {cacheesCochees.length} hors de la recherche : {cacheesCochees.map((id) => parId.get(id)?.nom ?? "?").join(", ")}.
              </p>
            )}
          </fieldset>
        )}
      </Rubrique>

      <Rubrique numero={3} titre="Diffusion et options">
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Prévenir par</legend>
          {canaux.map((c) => {
            const horsCible = CANAUX_SALON.includes(c.canal) && cible !== "TOUS";
            const indisponible = !c.disponible || horsCible;
            return (
              <label key={c.canal} className={`flex min-h-12 items-start gap-3 py-2 ${indisponible ? "opacity-60" : "cursor-pointer"}`}>
                <input
                  type="checkbox"
                  name="canal"
                  value={c.canal}
                  disabled={indisponible}
                  checked={!indisponible && canauxCoches.includes(c.canal)}
                  onChange={(e) => {
                    const coche = e.currentTarget.checked;
                    setCanauxCoches((liste) => (coche ? [...liste, c.canal] : liste.filter((x) => x !== c.canal)));
                  }}
                  className="mt-px size-6 shrink-0 accent-primaire"
                />
                <span>
                  {LIBELLES_CANAL_BUREAU[c.canal]}
                  {indisponible && (
                    <span className="block text-sm text-texte-secondaire">
                      {horsCible && c.disponible ? "Seulement pour un message à tout le monde." : c.raison}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
          <p className="text-sm text-texte-secondaire">
            Rien de coché : le message est rangé ici, sans prévenir personne. Chacun garde ses choix de « Mon profil ».
          </p>
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Options</legend>
          {defauts.reponsesPermises && (
            <Case
              label="Autoriser les réponses des membres (le bureau est prévenu à chaque réponse)"
              name="reponsesOuvertes"
              id="bureau-reponses"
              defaultChecked={brouillon?.reponsesOuvertes ?? defauts.reponses}
            />
          )}
          <Case
            label="Demander une confirmation de lecture (bouton « J'ai lu », relance possible)"
            name="accuseDemande"
            id="bureau-accuse"
            defaultChecked={brouillon?.accuseDemande ?? defauts.accuse}
          />
          <label className="flex min-h-12 cursor-pointer items-start gap-3 py-3">
            <input
              type="checkbox"
              checked={programmer}
              onChange={(e) => setProgrammer(e.currentTarget.checked)}
              className="mt-px size-6 shrink-0 accent-primaire"
            />
            <span>Programmer l&apos;envoi</span>
          </label>
          {/* Un calendrier pour le jour, un sélecteur pour l'heure : les deux contrôles natifs du
              téléphone, plus simples à manier qu'un champ « date et heure » d'un seul tenant. */}
          {programmer && (
            <div className="grid grid-cols-2 gap-3 pl-9">
              <Champ
                label="Jour"
                name="programmeJour"
                id="bureau-programme-jour"
                type="date"
                required
                defaultValue={brouillon?.programmeJour}
                erreur={etat.erreurs?.programmeJour}
              />
              <Champ label="Heure" name="programmeHeure" id="bureau-programme-heure" type="time" required defaultValue={brouillon?.programmeHeure || "18:00"} />
              <p className="col-span-2 text-sm text-texte-secondaire">À l&apos;heure du club. Les destinataires sont comptés au moment de l&apos;envoi.</p>
            </div>
          )}
          {brouillon?.aDejaReunion ? (
            <p className="py-2 text-sm text-texte-secondaire">Ce message convoque déjà une réunion : elle se règle sur sa page.</p>
          ) : (
            <label className="flex min-h-12 cursor-pointer items-start gap-3 border-t border-bordure/60 py-3">
              <input
                type="checkbox"
                name="avecReunion"
                checked={avecReunion}
                onChange={(ev) => setAvecReunion(ev.currentTarget.checked)}
                className="mt-px size-6 shrink-0 accent-primaire"
              />
              <span>
                <strong>Créer une réunion</strong>
                <span className="block text-sm text-texte-secondaire">
                  Tu la régleras à l&apos;étape suivante. Les destinataires du message seront les convoqués.
                </span>
              </span>
            </label>
          )}
        </fieldset>
      </Rubrique>
      </div>

      {avecReunion && (
        <fieldset hidden={etape !== 2} className="flex min-w-0 flex-col gap-4">
          <legend className="mb-4 font-titre text-2xl">Quand et où a lieu la réunion ?</legend>
          <p className="text-texte-secondaire">
            « {titreSaisi.trim() || "Sans titre"} » · convoqués : <strong className="text-texte">{nombre}</strong> {nombre > 1 ? "destinataires" : "destinataire"} du message.
          </p>
          <ChampsReunion lieux={lieux} initial={brouillon?.reunion ?? null} erreurs={etat.erreurs} />
        </fieldset>
      )}

      {etat.erreur && <Alerte type="erreur">{etat.erreur}</Alerte>}
      {etat.succes && <Alerte type="succes">{etat.succes}</Alerte>}

      {avecReunion && etape === 1 ? (
        <>
          <Bouton type="button" className="w-full" onClick={suivant}>
            Suivant
          </Bouton>
          <div className="flex flex-wrap gap-3">
            <Bouton type="submit" name="mode" value="brouillon" variante="secondaire" disabled={enCours || tropLourd}>
              {brouillon ? "Mettre à jour le brouillon" : "Enregistrer en brouillon"}
            </Bouton>
          </div>
          <p className="text-base text-texte-secondaire">Ensuite : la réunion.</p>
        </>
      ) : avecReunion ? (
        <>
          <div className="flex gap-3">
            <Bouton type="button" variante="secondaire" className="flex-1" onClick={() => setEtape(1)} disabled={enCours}>
              ‹ Retour
            </Bouton>
            <Bouton type="submit" name="mode" value={programmer ? "programmer" : "publier"} className="flex-[2] whitespace-nowrap" disabled={enCours || tropLourd} aria-busy={enCours}>
              {enCours ? "Un instant…" : programmer ? "Programmer" : "Envoyer"}
            </Bouton>
          </div>
          <div className="flex flex-col gap-3">
            <Bouton type="submit" name="mode" value="reunion_seule" variante="secondaire" disabled={enCours}>
              Créer la réunion sans publier le message
            </Bouton>
            <Bouton type="submit" name="mode" value="brouillon" variante="secondaire" disabled={enCours || tropLourd}>
              {brouillon ? "Mettre à jour le brouillon" : "Enregistrer en brouillon"}
            </Bouton>
          </div>
          {programmer && <p className="text-sm text-texte-secondaire">La réunion est créée tout de suite ; le message partira à la date choisie, et c&apos;est lui qui préviendra.</p>}
        </>
      ) : (
      <div className="flex flex-wrap gap-3">
        <Bouton type="submit" name="mode" value={programmer ? "programmer" : "publier"} disabled={enCours || tropLourd} aria-busy={enCours}>
          <Icone nom={programmer ? "horloge" : "partage"} taille={20} />
          {enCours
            ? "Un instant…"
            : programmer
              ? brouillon?.statut === "PROGRAMME"
                ? "Mettre à jour l'envoi programmé"
                : "Programmer l'envoi"
              : brouillon?.statut === "PROGRAMME"
                ? "Envoyer maintenant"
                : "Envoyer"}
        </Bouton>
        <Bouton type="submit" name="mode" value="brouillon" variante="secondaire" disabled={enCours || tropLourd}>
          {brouillon?.statut === "PROGRAMME" ? "Remettre en brouillon" : brouillon ? "Mettre à jour le brouillon" : "Enregistrer en brouillon"}
        </Bouton>
      </div>
      )}
    </form>
  );
}

/**
 * Une **section** du formulaire, numérotée dans l'ordre où l'on écrit : le message, à qui, comment le
 * faire savoir. Le formulaire se lit comme une suite d'étapes, pas comme une colonne de champs.
 */
function Rubrique({ numero, titre, children }: { numero: number; titre: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-bordure/70 p-3 ordi:p-4" aria-labelledby={`rubrique-${numero}`}>
      <h3 id={`rubrique-${numero}`} className="text-lg font-semibold">
        {titre}
      </h3>
      {children}
    </section>
  );
}
