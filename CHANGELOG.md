# Notes de version

Ce que chaque version change, rédigé depuis l'historique du dépôt à chaque publication.

## 0.97.1

### Nouveautés

- **bureau** : l'écran du stockage part du mode — serveur ou Drive

### Autres changements

- **etat** : v0.97.0 publiée

## 0.97.0

### Nouveautés

- **bureau** : Drive du club au choix — kDrive, Google Drive ou OneDrive

### Corrections

- **bureau** : un seul lien, celui du Drive du club, pour le bouton et le stockage

### Autres changements

- **etat** : v0.96.1 publiée

## 0.96.1

### Nouveautés

- **bureau** : kDrive rangé par catégorie, puis année, période et message
- **bureau** : kDrive synchronisé, rangé par année, période puis message

### Corrections

- **bureau** : le champ du jeton kDrive dit à quoi il sert

## 0.96.0

### Nouveautés

- **bureau** : kDrive — dossier par défaut HEMA_Organizer/Documents_Association
- **bureau** : kDrive — jamais d'effacement, l'adresse du kDrive suffit
- **bureau** : documents rangés sur le kDrive du club, au choix

### Autres changements

- **etat** : v0.95.1 publiée

## 0.95.1

### Corrections

- **reunions** : un désistement sur le cours vaut désistement à la réunion qui y est placée
- **reunions** : plus de convocation — la publication du message fait foi
- **reunions** : une réunion placée dans un cours suit ses réponses ; « Ajouter une partie… » en menu

### Autres changements

- réunions sans convocation, réponses suivies du cours
- **etat** : v0.95.0 publiée

## 0.95.0

### Nouveautés

- **bureau** : ajouter une réunion à un message déjà publié
- **bureau** : réunions du Bureau — convocation, réponses, procurations, programme

### Autres changements

- réunions du Bureau dans CLAUDE.md et l'état d'avancement
- **etat** : v0.94.0 publiée

## 0.94.0

### Nouveautés

- **bureau** : la même vue des messages pour tout le monde (bascule En cours / Archivés)
- **bureau** : une seule page pour le groupe Bureau — le fil mène à l'espace
- **bureau** : l'espace Bureau perd son onglet Messages, qui répétait le fil
- **bureau** : crayon flottant pour écrire, onglet Brouillons, Drive en rond flottant
- **bureau** : rond « Drive du club » sur les seules pages de base
- **bureau** : rond « Drive du club » pour tout le monde, accueil compris
- **bureau** : rond flottant « Drive du club » sur toutes les pages, sous le crayon

### Corrections

- **ui** : les ronds flottants s'effacent quand un volet est ouvert

### Autres changements

- **bureau** : onglets dans l'ordre Messages, Documents, Brouillons, Programmés
- **bureau** : épinglés séparés des autres messages, pour tout le monde
- Revert "feat(bureau): l'espace Bureau perd son onglet Messages, qui répétait le fil"
- **bureau** : volet — « Espace Bureau » à sa petite taille d'origine, rectangulaire
- **bureau** : volet — « Espace Bureau » rectangulaire, en bas après les liens, un peu moins large
- **bureau** : « Espace Bureau » en haut, pleine largeur, dans le volet et le fil ; plus de crayon
- **bureau** : volet du parchemin — « Espace Bureau » centré, sans crayon
- **ui** : ronds flottants plus haut au-dessus de la barre d'onglets du téléphone
- **etat** : v0.93.0 publiée

## 0.93.0

### Nouveautés

- **bureau** : déposer des documents sans message ; bouton Drive dans l'onglet Documents
- **bureau** : déposer des documents depuis l'onglet Documents ; bouton Espace Bureau plein
- **bureau** : effacement automatique en option ; marche à suivre vers le Drive dans le rappel
- **bureau** : message et documents archivés ensemble, dissociables ; garde-fou d'espace
- **bureau** : archiver un document à la main ; deux ans par défaut, quatre rappels
- **bureau** : onglet Documents dans le fil pour tous, archives comprises
- **bureau** : titre « Communication associative »
- **en-tête** : « Tout marquer comme lu » toujours présent ; titre « Communications association »
- **bureau** : espace réservé au groupe Bureau ; épinglés non lus avec point
- **en-tête** : « Voir tout le fil » du Bureau, crayon pour créer, petit bouton Espace Bureau
- **en-tête** : non lus dans les volets — point par élément, bulle, lu à l'ouverture
- **bureau** : message en lecture seule, bouton « Modifier le message » pour le groupe Bureau
- **bureau** : volet du parchemin avec aperçus, une page par message
- **admin** : rubrique « Bureau » — Drive, archives, valeurs par défaut du formulaire
- **bureau** : « Anciens » devient « Archivés »
- **bureau** : modifier un envoi programmé, libellés dédiés et journal
- **bureau** : brouillons à reprendre dans le formulaire, onglet Programmés détaillé
- **bureau** : « Écrire » regroupe le formulaire et les brouillons, formulaire en trois sections
- **bureau** : un onglet par outil (Messages, Écrire, Brouillons, Anciens, Documents)
- **bureau** : page plus courte au téléphone
- **bureau** : flèche de téléchargement à côté de chaque pièce jointe
- **bureau** : export du message réservé au groupe Bureau, pièces jointes pour tous
- **droits** : groupe « Bureau » de l'association, seul à écrire depuis la page Bureau
- **bureau** : archives par année, deux ans au plus, rappels avant effacement, export
- **bureau** : réponses des membres, lu/non lu, brouillons, envois programmés, épingles, catégories
- **bureau** : archivage par période, effacement automatique, bouton Drive toujours visible
- **bureau** : cases à cocher pour les personnes et les canaux de notification
- **bureau** : page Bureau — messages et documents au club, notifications, lien du Drive

### Corrections

- **en-tête** : pied des volets — séparation de bout en bout, boutons au-dessus de la barre du bas
- **bureau** : pas de bulle pour les épinglés ni les archivés, épinglés surlignés
- liste « Que veux-tu faire ? » entière au téléphone ; événement en lecture seule
- **captures** : rallumer « Sélection multiple » avant de cocher des lignes

### Autres changements

- **bureau** : rubriques du formulaire sans pastilles numérotées
- **en-tête** : ligne de séparation entre les liens et les boutons des volets
- **en-tête** : crayon et Espace Bureau sur leur ligne, détachés des liens
- **en-tête** : plus d'air entre les liens et les boutons au pied des volets
- **bureau** : « groupe Bureau » au lieu d'« encadrement » dans les commentaires
- **bureau** : les épinglés à part dans le volet du parchemin
- bulle du Bureau et messages épinglés
- **en-tête** : le crayon des volets à droite
- **bureau** : calqué sur les événements — volet partagé, fiche, « Que veux-tu faire ? »
- export de l'annuaire dans le guide administrateur, guides PDF régénérés

## 0.92.0

### Nouveautés

- **membres** : choix des colonnes de l'export, taux de présence et désistements
- **membres** : export de l'annuaire en CSV et liste des adresses email

### Autres changements

- état v0.92.0

## 0.91.0

### Nouveautés

- **audit** : filtres par types multiples, séance et adresse IP ; anticipés au journal

### Autres changements

- état v0.91.0

## 0.90.1

### Corrections

- **desistements** : couleurs franches, anticipés retirés, icône « Pas venu »

### Autres changements

- état v0.90.1

## 0.90.0

### Nouveautés

- **desistements** : onglets Séances et Personnes en graphiques, désistement non signalé

### Autres changements

- état v0.90.0

## 0.89.0

### Nouveautés

- **tableau-de-bord** : trois onglets, désistements en graphiques

### Autres changements

- état v0.89.0

## 0.88.0

### Nouveautés

- **desistements** : page détaillée, nom par nom, filtrable par date et personne

### Autres changements

- état v0.88.0

## 0.87.0

### Nouveautés

- **desistements** : désistement de dernière minute, réglable et activable à part

## 0.86.1

### Nouveautés

- **desistements** : notification « Désistement », plus « de dernière minute »

## 0.86.0

### Nouveautés

- **audit** : journal lisible — groupé par jour, en français, détails en clair

## 0.85.0

### Nouveautés

- **audit** : filtrer le journal par personne, trier par date ou par personne
- **desistements** : l'horodatage dans le journal d'audit, pas sur les écrans
- **desistements** : délai jusqu'à 2 semaines, horodatage, stats au tableau de bord
- **presences** : historique des réponses, désistements sur la fiche, délai d'alerte réglable

## 0.84.1

### Nouveautés

- **selection** : les jours sélectionnés se voient dans la liste

### Autres changements

- « Programme » dans le README et la doc, état v0.84.0

## 0.84.0

### Nouveautés

- **programme** : « Planning » devient « Programme », jours en liste, « Ajouter un élément »

### Autres changements

- **etat** : v0.80.2 à v0.83.0

## 0.83.0

### Nouveautés

- **selection** : commandes du mode dans la barre du bas au téléphone, crayon flottant sur PC

## 0.82.0

### Nouveautés

- **planning** : menus du programme au planning, ✕ et Appliquer, crayon seul

## 0.81.0

### Nouveautés

- **seances** : bouton crayon et sélection des séances pour tous

## 0.80.2

### Nouveautés

- **presences** : choisir ses cours dans la réponse groupée

## 0.80.1

### Nouveautés

- **presences** : la réponse groupée suit le filtre des séances
- **presences** : répondre pour des dates précises, bouton d'entrée en avant

### Autres changements

- réponse groupée sur des dates précises et selon le filtre

## 0.80.0

### Nouveautés

- **seances** : lisibilité du programme — la description garde ses retours à la ligne (écran, pages de partage, emails, Discord, Telegram, API ; les « \n » écrits en toutes lettres sont rétablis) et un pointillé sépare les parties
- **presences** : choix des cours par présence (facultatif, réglage du club) — cases après « Présent », compteur par cours sur la carte, statistiques par cours, niveau et mois au tableau de bord ; migration `choix_des_cours`
- **notifications** : délais des rappels aux personnes sans réponse réglables par le club (0 à 3, de 1 à 30 jours ; titres « Cours demain » / « Cours dans N jours »)
- **presences** : répondre pour toutes les séances à venir d'une période en un geste (réponses déjà données gardées par défaut)
- **seances** : retirer un élément du programme de plusieurs séances à la fois (choisi par son nom ; séances annulées ou commencées et ateliers liés laissés de côté)

### Autres changements

- guides, README, SECURITE et cahier des charges pour les retours du 2/11
- état du 2/11 — retours du club d'Arras

## 0.79.0

### Nouveautés

- **accueil** : la vue Club montre le programme du cours comme au planning
- **planning** : régler plusieurs éléments d'un coup et remplacer un thème en sélection multiple
- **admin** : templates de cours, appliqués à des dates d'une période
- **membres** : état du lien en code couleur, libellés détaillés et légende

### Corrections

- **seances** : historique, accueil et tableau de bord ne comptent un cours comme passé que le lendemain

### Autres changements

- **captures** : scènes des gestes de masse du planning sur ordinateur
- état du 26/10 et scènes de capture des templates

## 0.78.0

### Corrections

- **alertes** : moins de 4 « Présent » confirmés déclenche l'alerte « peu de monde », quoi qu'il arrive

### Autres changements

- **readme** : séance du jour, planning modifié, code d'activation du bureau

## 0.77.0

### Nouveautés

- **auth** : code d'activation à usage unique, remis de vive voix, exigé pour activer la 2FA d'un membre du bureau
- **auth** : 2FA obligatoire pour le bureau dès l'entrée, gérée dans l'espace admin, réinitialisation demandée au bureau depuis le profil
- **notifications** : Planning modifié — une notification de téléphone par jour, suppressions annoncées à l'application seulement, thème ou instructeur principal comme seuls déclencheurs
- **notifications** : « Planning modifié » annonce aussi les retraits, la description seulement avec le thème ou l'instructeur
- **seances** : la séance du jour en tête, une séance commencée grisée et figée jusqu'au lendemain
- **notifications** : « Planning modifié » prévient les instructeurs des ajouts et changements
- **reparation** : contrôle des codes de secours jamais affichés

### Corrections

- **auth** : toute réinitialisation de 2FA d'un membre du bureau exige un code d'activation, la sienne comprise
- corrections des relectures de bugs et de sécurité
- **notifications** : « Supprimé » plutôt que « Retiré » dans Planning modifié
- **auth** : la double authentification ne garde plus que l'espace admin

### Autres changements

- **guides** : PDF régénérés
- **etat** : 2FA de l'espace admin, séance commencée, Planning modifié

## 0.76.0

### Corrections

- **telephone** : liens activés dans la liste des périodes, et la raison des canaux absents dans la matrice
- **admin** : fiche d'un membre — ni rubrique des droits admin, « ‹ Membres » pour revenir, saison d'arrivée visible au téléphone

### Autres changements

- **etat** : v0.76.0

## 0.75.0

### Nouveautés

- **admin** : au téléphone, la fiche d'un membre règle le rôle par un curseur Membre | Instructeur
- **admin** : la fiche d'un membre choisit le rôle dans une liste, et Membres ne nomme plus d'administrateur

### Autres changements

- page d'accueil, guides et déploiement orientés clubs d'AMHE, captures téléphone et bureau
- un commentaire publié ne cite plus personne

## 0.74.0

### Nouveautés

- **planning** : une couleur par thème de cours, enregistrée, et une par partie
- **evenements** : sur téléphone, annonces groupées « À publier » / « Publiés » avec leurs boutons
- **planning** : le lien vers le journal des modifications quitte l'en-tête
- **admin** : nommer un administrateur — recherche toujours là, liste repliée à dix noms
- **ateliers** : la séance souhaitée se choisit dans un menu déroulant

### Corrections

- **evenements** : pastille sous le titre, et les gestes du volet partent d'un toucher
- **deploiement** : le job de déploiement peut lire le dépôt privé

## 0.73.0

### Nouveautés

- **planning** : sur ordinateur, ↑ ↓ déplacent d'une place dans l'ordre de lecture
- **telephone** : bascule au doigt ou à la petite largeur, et une seule façon de faire partout
- **telephone** : annuaire en lignes, fiche d'un membre en boutons, tuile de présence dans l'historique
- **selection** : la sélection multiple au format téléphone
- **telephone** : événements, profil, périodes et notifications resserrés
- **planning** : sur téléphone, le niveau se choisit en quatre boutons — et le bandeau des séances perd sa phrase
- **planning** : la barre d'édition s'allège — l'explication passe derrière un « i »
- **admin** : sur téléphone, menu en liste et présences en trois boutons
- **ateliers** : sur téléphone, deux boutons pour décider et un assistant pour proposer
- **seances** : sur téléphone, la carte d'une séance se resserre
- **planning** : sur téléphone, le mode modification se règle aux gestes
- **planning** : l'ordre dans une partie devient libre — l'atelier se pose avant l'option à l'ajout
- **planning** : le niveau se lit en chevrons — un, deux ou trois, seulement s'il y a un niveau
- **planning** : un petit écu par nature d'élément — fasce ondée, sautoir, chevron, croix

### Corrections

- **telephone** : barre de sélection claire comme la barre d'édition, et le titre « Modification » revient
- **telephone** : barre d'édition sans vide, « Valider » sous une ligne réglée, toutes les réponses sur la carte
- **suivi** : la taille de la fenêtre se relit à chaque trame
- **suivi** : la barre des captures suit la passe là où elle tourne
- **suivi** : la barre des captures suit la passe en cours
- **affichage** : défauts relevés sur les captures
- seconde relecture — bascule sans trou, ancre mal formée, volet des ateliers, flèches
- **2fa** : à la première activation par la connexion, les codes de secours s'affichent enfin
- corrections des relectures de bugs et de sécurité
- **suivi** : les portes se mesurent à côté — le tableau ne se fige plus
- **deploiement** : la stack se retrouve par son nom — supprimer et recréer depuis le modèle ne casse plus le déploiement
- **deploiement** : une image inchangée garde son conteneur — le test ne l'attend plus redémarrer

### Autres changements

- **etat** : la journée téléphone
- **deploiement** : script de déploiement partagé et flux « Test du déploiement »
- **etat** : déploiement automatique
- **deploiement** : redéploiement automatique sur Portainer par un runner auto-hébergé, sauvegarde avant migration

## 0.72.2

### Nouveautés

- **profil** : chacun ne voit que les notifications qui peuvent lui arriver

## 0.72.1

### Nouveautés

- **notifications** : désistement de dernière minute envoyé à tous les instructeurs, sauf ceux qui ne viennent pas

## 0.72.0

### Nouveautés

- **notifications** : désistement de dernière minute, aux instructeurs de la séance

### Corrections

- **suivi** : la trame ne dépasse plus la hauteur de la fenêtre — le haut (constructions) reste visible

### Autres changements

- **etat** : v0.72.0

## 0.71.1

### Nouveautés

- **planning** : structure éditable dès le mode modification, couleurs des éléments selon le thème

### Autres changements

- **etat** : v0.71.1

## 0.71.0

### Nouveautés

- atelier sans surlignage, thèmes d'échauffement, animateurs d'atelier
- **planning** : une seule partie par défaut, migration tout en partie 1
- **planning** : « Partie N » seulement à partir de deux parties, pied de carte Modifier / Ajouter une partie, case atelier réglable
- **planning** : parties numérotées et éléments (échauffement, cours, option, atelier)

### Corrections

- **suivi** : les captures se comptent sur la passe en cours, et le verdict « à jour » se lit

### Autres changements

- **etat** : v0.71.0, consignes de déploiement
- parties et éléments dans CLAUDE.md et l'état de reprise
- **etat** : reprise au 06/10, v0.70.3

## 0.70.3

### Autres changements

- **partage** : des liens partout, en petite taille, comme sur les cartes de séance

## 0.70.2

### Nouveautés

- **ui** : les boutons « Modifier » au même endroit sur tous les onglets
- **seances** : une séance annulée rend ses ateliers à la file, et sa fiche le dit

## 0.70.1

### Corrections

- **planning** : la barre de sélection ne colle plus, « Modifier le planning » est plein

## 0.70.0

### Nouveautés

- **planning** : modification multiple et « Sélectionner par jour »
- **seances** : « Modifier le programme » ouvre le planning sur les séances cochées
- **seances** : en modification, le programme est un bouton pleine largeur vers le planning

### Autres changements

- **e2e** : la carte du planning se retrouve depuis sa case

## 0.69.2

### Nouveautés

- **seances** : le thème détaillé ne se saisit plus — le programme se règle dans le planning

## 0.69.1

### Corrections

- **public** : aucun thème d'exemple dans le dépôt public, comme pour les lieux

## 0.69.0

### Nouveautés

- **seances** : modification par sélection, et l'interrupteur « Sélection multiple »
- **evenements** : les gestes d'une annonce passent par « Que veux-tu faire ? »
- **club** : le fuseau horaire se règle dans l'administration
- **ui** : plus aucune liste native — ChampListe et ListeDeroulante partout
- **seances** : lecture seule par défaut, « Modifier les séances » et « Que veux-tu faire ? »
- **seances** : l'alternative ne se saisit plus — les options et cours du planning la remplacent

### Corrections

- **build** : le fuseau se pose depuis demarrerTaches, plus depuis instrumentation
- **ui** : une liste déroulante n'élargit plus sa carte ; trois scénarios e2e remis à jour

### Autres changements

- **e2e** : la sélection des séances se teste en admin, après zz-liens ; état au 06/10
- **code** : pas de date d'arbitrage dans les fichiers publiés
- **club** : les thèmes du club quittent constants.ts, la palette --marque-* morte est retirée
- **e2e** : l'ajout d'un membre n'envoie aucun email ; « Gérer » visé seul dans l'annuaire
- **etat** : reprise au 05/10 — v0.68.1, cause du bouton bloqué, gestes rouges à jour

## 0.68.1

### Corrections

- **public** : un test ne dépend plus d'un prénom que le miroir remplace

## 0.68.0

### Nouveautés

- **evenements** : les gestes d'une annonce, seulement ceux qui s'y appliquent
- **ateliers** : chaque proposition pose « Que veux-tu faire ? »
- **membres** : le volet « Gérer » d'une ligne pose la même question que la fiche
- **presences** : la barre de correction ne propose que les réponses utiles
- **membres** : la fiche d'un membre pose « Que veux-tu faire ? »

### Corrections

- **react** : corriger le ping perdu du React embarqué par Next 15.5
- **attente** : « Que veux-tu faire ? » a la même garde d'attente que les autres boutons
- **attente** : relancer le rendu qu'une action laisse suspendu, et le dire si le serveur se tait
- **serveur** : journal WAL au démarrage et délai sur les envois push

### Autres changements

- **attente** : la cause mesurée est le ping perdu de pingSuspendedRoot, la relance devient la ceinture
- **gestes** : désactiver, dépublier et oublier passent aussi en rouge
- **gestes** : rouge pour tout ce qui supprime, efface, retire, réinitialise ou révoque
- **annulation** : « aujourd'hui » se compte à l'heure du club, pas en UTC
- **notifications** : chaque bouton d'enregistrement dit ce qu'il enregistre
- **e2e** : les rôles en masse passent par « Que veux-tu faire ? »
- **etat** : « Que veux-tu faire ? » partout dans l'administration
- **admin** : plus de vert, et le rouge gardé à ce qui ne se défait pas
- **ui** : « Que veux-tu faire ? » devient une forme commune

## 0.67.0

### Nouveautés

- **membres** : « Que veux-tu faire ? » — un geste, une explication, un bouton

### Corrections

- **membres** : « Au club depuis » se choisit en saison d'arrivée
- **admin** : l'espace admin ne se referme plus en plein travail

## 0.66.0

### Corrections

- **notifications** : les messages personnels ne partent qu'aux personnes qui ont un accès actif
- **liens** : le lien de début de trimestre ne part qu'à qui a déjà un lien en service
- **membres** : ajouter un membre n'envoie plus de lien tout seul

## 0.65.0

### Nouveautés

- **membres** : gestes d'accès à la ligne, en sélection et pour tout le monde
- **admin** : « Mise à jour disponible » dans le profil, avec ses notes de version

### Corrections

- **membres** : changer une adresse n'envoie plus de lien tout seul
- **suivi** : les constructions bougent à chaque image, et l'étape longue a sa barre de temps
- **suivi** : une construction en cours ne décale plus les colonnes du tableau

## 0.64.0

### Nouveautés

- **themes** : un thème choisi est clair ou sombre, et la liste les sépare
- **themes** : six accents Catppuccin de plus — Green, Lavender, Teal, Peach, Sapphire, Flamingo

### Corrections

- **lieux** : les salles du club reviennent dans « Thèmes et lieux »

## 0.63.0

### Nouveautés

- **themes** : trois thèmes Catppuccin — Mocha, Macchiato et Frappé
- **suivi** : le tableau suit les constructions GitHub, étape par étape

### Corrections

- **mobile** : la fin de page ne passe plus sous la barre d'onglets

## 0.62.0

### Nouveautés

- **planning** : niveau et description attendent le thème, comme le second attend le premier

### Corrections

- **demo** : le renvoi du garde-fou menait à un document qui n'existe pas

### Autres changements

- SQLite sans référence à la taille du club
- décrire l'état actuel, sans historique
- **deploiement** : le registre n'est plus « ghcr.io », c'est celui que le dépôt a configuré
