-- =============================================================================
-- Remettre dans l'ordre et estimer : ajout des types de question `ordre` et `estimer`.
-- Seuls dans ce fichier : une nouvelle valeur d'enum ne peut pas être utilisée
-- dans la transaction qui l'ajoute. Tout le reste est dans le fichier suivant.
-- =============================================================================
alter type public.type_question add value if not exists 'ordre';
alter type public.type_question add value if not exists 'estimer';
