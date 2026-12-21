# Colocation Mérignac, 2024 à 2026

Dossier fictif proche du cas de Léo : colocation meublée de trois chambres à Mérignac, SIRET fictif `91234567500009` (clé de Luhn valide). Activité ouverte le 01/09/2024, trois exercices : 2024 partiel, 2025 et 2026 complets.

## Bien

Prix 268 000 EUR : terrain 40 200 EUR (15 %), bâtiment 227 800 EUR, frais d'acquisition 19 600 EUR incorporés. Mobilier 9 800 EUR sur 84 mois. Ventilation par la grille de composants du moteur Python (gros oeuvre 40 %, toiture 10 %, façade 10 %, électricité 10 %, plomberie 10 %, agencements 20 %).

Emprunt 250 000 EUR au 01/09/2024, 3,65 %, 300 mois, mensualité 1 271,76 EUR, assurance 20,83 EUR, première échéance le 05/10/2024. Apport 60 000 EUR.

## Ce que le cas prouve

- 2024 : déficit de charges (frais de dossier et garantie du prêt), déficit LMNP créé 2 535,36 EUR, dotation entièrement reportée (art. 39 C).
- 2025 et 2026 : dotation plafonnée au résultat avant amortissements, excédent ajouté au stock 39 C. Le déficit 2024 n'est pas imputé (résultat fiscal nul), il reste en stock.
- Continuité : à-nouveaux 2026 (`an_2026`) issus de la clôture 2025.

## Oracle

`expected.json` et `fec-2026.txt` sont la sortie de `lmnp_core.build` (moteur Python v1), exécuté le 21/12/2026. Le moteur TypeScript v2 doit retrouver chaque montant au centime, en enchaînant les trois exercices ou en démarrant en 2026 avec les reports d'ouverture.

Écart connu : les cases 5GA à 5GJ de la 2042-C-PRO suivent le millésime 2025 dans l'oracle (5GJ = déficits 2024). Pour les revenus 2026, la v2 décale d'un an (5GI = 2024, 5GJ = 2025), en attendant la publication du formulaire.
