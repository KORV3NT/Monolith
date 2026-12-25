# Sécurité

## Signaler une faille

N'ouvre pas d'issue publique. Utilise **Security > Report a vulnerability** sur la page du dépôt : le message reste privé jusqu'à la correction.

Décris le problème, comment le reproduire et ses conséquences possibles. Ne joins ni clé Steam, ni jeton, ni fichier de launcher contenant des identifiants.

Seule la dernière version publiée reçoit des corrections.

## Ce que fait Monolith

- Il lit les fichiers et les clés de registre des launchers, sans jamais les modifier.
- La clé Steam facultative est chiffrée par Windows (DPAPI). Elle est envoyée à Steam dans un en-tête, jamais dans une adresse, et n'est ni affichée ni exportée.
- L'interface est isolée du système : ni Node.js, ni accès réseau, et une liste fermée de commandes autorisées.
