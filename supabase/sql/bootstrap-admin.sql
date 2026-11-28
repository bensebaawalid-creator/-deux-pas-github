-- Désignation du PREMIER administrateur (à exécuter une seule fois dans l'éditeur SQL Supabase).
-- Prérequis : la personne a créé un compte (page /association, onglet « Créer un compte »)
-- et confirmé son adresse e-mail. Les administrateurs suivants s'ajoutent depuis
-- l'onglet « Équipe » de l'administration.
insert into app.staff (user_id, role)
select id, 'admin' from auth.users where lower(email) = lower('<ADRESSE-EMAIL-DE-L-ADMINISTRATEUR>')
on conflict (user_id) do update set role = 'admin';

select app.audit(null, 'system', 'staff.bootstrap', 'user', s.user_id::text, '{}')
from app.staff s join auth.users u on u.id = s.user_id
where lower(u.email) = lower('<ADRESSE-EMAIL-DE-L-ADMINISTRATEUR>');

-- À la première connexion sur /equipe (ou VITE_ADMIN_PATH), l'administrateur
-- enrôle obligatoirement une application d'authentification (TOTP).
