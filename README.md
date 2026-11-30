# La ville du carnet

Vue « ville » du [Carnet d'entraînement](https://cedr-cmyk.github.io/carnet-entraineur/), pour l'entraîneur.

- Un quartier par club, plus le centre-ville (QG, Bureau RGPD, Bibliothèque, Partenaires).
- Dans chaque club : Accueil (inscriptions à valider), Pas de tir (séances des 7 prochains jours), Stade (concours des 3 prochaines semaines), Atelier (matériel à réparer), et une maison par archer.
- Les bâtiments s'allument quand il y a quelque chose à faire : rouge = urgent, orange = à regarder, bleu = bientôt.
- La ville elle-même ne modifie rien. Toucher une ligne (un archer, une séance, un concours, une inscription, un matériel) ouvre le carnet **dans la ville**, directement sur la bonne fiche et le bon club. On y travaille normalement ; au retour, la ville se met à jour.
- Toucher le nom d'un club (ou son terrain) zoome sur son quartier.
- Règles : maisons toutes identiques, ordre alphabétique, aucun classement, aucune statistique de présence.
- Même compte que le carnet (même adresse `cedr-cmyk.github.io`, donc la connexion est partagée). Aucun script Supabase nécessaire.
