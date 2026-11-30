# La ville du carnet

Vue « ville » du [Carnet d'entraînement](https://cedr-cmyk.github.io/carnet-entraineur/), pour l'entraîneur.

- **Une seule ville à l'écran** : la **Capitale** (QG, Bureau RGPD, Bibliothèque, Partenaires) ou la ville d'un club. La **🚉 Gare** (bâtiment ou bouton en haut à gauche) montre les départs : on choisit une ville, le train part et arrive dans l'autre. Le bouton 📍 en haut ouvre le tableau de bord complet de la ville où l'on est.
- Dans chaque club : Accueil (inscriptions à valider), Pas de tir (séances des 7 prochains jours), Stade (concours des 3 prochaines semaines), Atelier (matériel à réparer), et une maison par archer.
- Les bâtiments s'allument quand il y a quelque chose à faire : rouge = urgent, orange = à regarder, bleu = bientôt.
- **On reste dans la ville** : chaque bâtiment montre les données du carnet ici même. La maison d'un archer montre sa fiche, ce qu'il a noté de nouveau, son carnet des derniers mois, ses concours et le matériel qu'on lui prête. Le Pas de tir, le Stade, l'Atelier et l'Accueil montrent le détail de chaque séance, concours, matériel et inscription. « ‹ Retour » remonte d'un cran.
- **Chaque archer a sa maison** (toutes identiques, avec son prénom) : le quartier s'agrandit avec le nombre d'archers.
- La ville ne modifie rien dans la base : valider une inscription, traiter une demande RGPD ou modifier une fiche se fait toujours dans le carnet.
- Toucher le nom d'un club (ou son terrain) zoome sur son quartier.
- Règles : maisons toutes identiques, ordre alphabétique, aucun classement, aucune statistique de présence.
- Même compte que le carnet (même adresse `cedr-cmyk.github.io`, donc la connexion est partagée). Aucun script Supabase nécessaire.
- **Vue archer** : dans la maison d'un archer, « 👁 Voir la ville comme… » montre la ville telle qu'il la verrait : sa maison (ses chiffres, son carnet, ses demandes), les séances de son club, ses concours et résultats, le matériel qu'on lui prête, les documents partagés avec lui. Les autres maisons sont fermées et sans nom. « Quitter » ramène à la vue entraîneur.
