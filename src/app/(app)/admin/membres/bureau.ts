/**
 * **Le mot du bureau à l'écran : « admin »** — celui de l'onglet qui porte le geste, « Comptes
 * admin ».
 *
 * L'annuaire ne donne ni ne retire le bureau : nommer ou retirer un administrateur est un geste de
 * « Comptes admin » et de nulle part ailleurs. Il ne fait que le **montrer**, par la pastille de la
 * liste et celle de la fiche — et ce mot est écrit **ici et une seule fois**, parce que deux mots pour
 * une même chose sur deux écrans voisins feraient douter qu'ils parlent du même droit.
 * `ROLE_LABELS.ADMIN` (« Administrateur ») reste le mot du **journal d'audit** et des écrans qui
 * nomment un rôle au long.
 */
export const LIBELLE_BUREAU = "admin";

/**
 * **Le mot du groupe « Bureau » de l'association** (`User.estBureau`) — qui, lui, se donne depuis
 * l'annuaire (case de la ligne et de la fiche, geste en masse). À ne pas confondre avec « admin »
 * ci-dessus, que le code appelle souvent « le bureau » par héritage.
 */
export const LIBELLE_GROUPE_BUREAU = "bureau";
