-- Vocabulaire : « quiz » devient « présentation » (ce que le formateur prépare) et « session » (le passage en direct).
-- Seules les phrases montrées à l'écran changent. Tables, colonnes, noms de fonctions et adresses gardent « quiz ».
-- Chaque fonction est reprise telle qu'elle est en base, avec la phrase remplacée : rien d'autre ne bouge
-- (droits et réglages conservés). Peut être rejouée sans effet.
do $migration$
declare
  phrases text[][] := array[
    -- Lues par les participants
    [$t$Aucun quiz en cours avec ce code. Il est peut-être terminé : demande$t$, $t$Aucune session en cours avec ce code. Elle est peut-être terminée : demande$t$],
    [$t$Aucun quiz en cours avec ce code.$t$, $t$Aucune session en cours avec ce code.$t$],
    [$t$Aucun quiz avec ce code.$t$, $t$Aucune session avec ce code.$t$],
    [$t$Le quiz n''a pas encore commencé.$t$, $t$La session n''a pas encore commencé.$t$],
    [$t$Tu ne participes pas à ce quiz. Rejoins-le avec son code.$t$, $t$Tu ne participes pas à cette session. Rejoins-la avec son code.$t$],
    [$t$Tu ne participes pas à ce quiz.$t$, $t$Tu ne participes pas à cette session.$t$],
    [$t$Ce quiz n''existe plus.$t$, $t$Cette session n''existe plus.$t$],
    [$t$Le rapport sera disponible à la fin du quiz.$t$, $t$Le rapport sera disponible à la fin de la session.$t$],
    [$t$Le rapport par email n''est pas disponible pour ce quiz.$t$, $t$Le rapport par email n''est pas disponible pour cette session.$t$],
    [$t$Trop de demandes pour ce quiz.$t$, $t$Trop de demandes pour cette session.$t$],
    -- Lues par le formateur ou l'administrateur
    [$t$Le quiz est terminé.$t$, $t$La session est terminée.$t$],
    [$t$Ce quiz est introuvable.$t$, $t$Cette présentation est introuvable.$t$],
    [$t$avant de lancer le quiz.$t$, $t$avant de lancer la présentation.$t$],
    [$t$utilise encore le code de ce quiz. Change le code du quiz, ou$t$, $t$utilise encore le code de cette présentation. Change son code, ou$t$],
    [$t$Ce code est déjà utilisé par un autre quiz.$t$, $t$Ce code est déjà utilisé par une autre présentation.$t$],
    [$t$Le mode compétition n''est pas activé pour ce quiz.$t$, $t$Le mode compétition n''est pas activé pour cette présentation.$t$],
    [$t$Cette personne pourra créer des quiz et voir ses séances.$t$, $t$Cette personne pourra créer des présentations et voir ses séances.$t$]
  ];
  f record;
  corps text;
  i int;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as definition
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosrc ~ '\mquiz\M'
  loop
    corps := f.definition;
    for i in 1 .. array_length(phrases, 1) loop
      corps := replace(corps, phrases[i][1], phrases[i][2]);
    end loop;
    if corps <> f.definition then execute corps; end if;
  end loop;
end
$migration$;
