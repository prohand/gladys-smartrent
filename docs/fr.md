# SmartRent

Pilotez depuis Gladys les appareils SmartRent de votre logement : serrures, thermostats, interrupteurs, variateurs, détecteurs de fuite d'eau et de mouvement. SmartRent équipe des appartements en location aux États-Unis et au Canada ; l'intégration utilise le même compte que l'application résident SmartRent.

## Fonctionnement

Les hubs SmartRent n'ont pas d'accès local : l'intégration passe par le cloud SmartRent, comme l'application résident. Les changements (porte déverrouillée, nouvelle température, fuite) arrivent en temps réel ; un rafraîchissement complet, à l'intervalle de votre choix, apporte aussi l'état de connexion et le niveau des batteries.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **SmartRent** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **E-mail** et **Mot de passe** : ceux de votre compte résident SmartRent.
- **Code à deux facteurs** : laissez-le vide, sauf si votre compte utilise la double authentification. Dans ce cas, enregistrez une première fois : SmartRent vous envoie un code (SMS ou e-mail) et l'état vous le demande. Saisissez le code dans ce champ et enregistrez à nouveau. La session est ensuite conservée : pas de nouveau code au redémarrage de l'intégration.
- **Intervalle de rafraîchissement (s)** : fréquence à laquelle tout est relu depuis SmartRent (300 s par défaut, 60 s minimum).

Enregistrez : l'état indique **Connecté**. Le bouton **Tester la connexion** se reconnecte et indique combien d'appareils ont été trouvés ; avec la double authentification, il redemande aussi un code à SmartRent quand le précédent a expiré.

## Appareils

Ouvrez l'onglet **Découverte** et ajoutez les appareils voulus :

| Appareil SmartRent     | Dans Gladys                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Serrure                | Serrure (verrouiller/déverrouiller), dernier événement (« Unlocked by keypad »...), batterie |
| Thermostat             | Température, humidité, consignes de chauffage et de climatisation, mode, ventilation, état   |
| Interrupteur           | Marche/arrêt                                                                                 |
| Variateur              | Niveau (0-100 %)                                                                             |
| Détecteur de fuite     | Fuite d'eau, batterie                                                                        |
| Détecteur de mouvement | Mouvement, batterie                                                                          |

Les températures sont en degrés **Fahrenheit**, l'unité de SmartRent. Un appareil hors ligne affiche le badge **injoignable**.

## Scènes et tableaux de bord

**Déclencheurs de scène** :

- **Porte verrouillée ou déverrouillée** : filtre par serrure et nouvel état ; variables : état, nom de la serrure, événement de la serrure (qui ou quoi l'a déverrouillée).
- **Fuite d'eau détectée** : filtre par détecteur ; variable : nom du détecteur.
- **Appareil hors ligne ou de retour** : filtre par appareil et statut ; variables : statut, nom de l'appareil.
- **Batterie faible** : la batterie d'un appareil passe sous 20 % ; variables : niveau de batterie, nom de l'appareil.

**Actions de scène** :

- **Verrouiller ou déverrouiller une porte** : sortie « verrouillage demandé ».
- **Verrouiller toutes les portes** : verrouille chaque porte qui ne l'est pas encore ; sortie : nombre de portes en cours de verrouillage.
- **Régler un thermostat** : mode, ventilation, consignes de chauffage et de climatisation (°F) ; les champs vides ne changent pas.
- **Actualiser les appareils SmartRent** : sorties nombre d'appareils et nombre d'appareils hors ligne.

**Widget de tableau de bord** — **Logement SmartRent** : portes verrouillées, température en direct des thermostats, état de chaque serrure et détecteur de fuite, appareils hors ligne, avec les boutons **Tout verrouiller** (demande une confirmation) et **Actualiser**.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-smartrent/issues).
