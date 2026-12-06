export const DEFAULT_BAIL_TEMPLATE = `CONTRAT DE BAIL COMMERCIAL MUNICIPAL
Référence du bail : {{reference_bail}}
Circonscription / Arrondissement : {{arrondissement}}

ENTRE LES SOUSSIGNÉS :

D’une part,
L’Administration Municipale, agissant au titre de la gestion des locaux commerciaux relevant de {{arrondissement}}, ci-après dénommée « le Bailleur » ;

Et d’autre part,
Madame / Monsieur {{commercant_nom_complet}}, attributaire commerçant, joignable par courrier électronique à l’adresse {{commercant_email}} et par téléphone au {{commercant_telephone}}, ci-après dénommé(e) « le Preneur » ;

IL A ÉTÉ CONVENU ET ARRÊTÉ CE QUI SUIT :

ARTICLE 1 — OBJET DU BAIL
Le Bailleur met à la disposition du Preneur, à titre précaire et commercial, le local municipal désigné sous l’appellation « {{local_nom}} » (identifiant local n° {{local_id}}), situé dans {{arrondissement}}, destiné exclusivement à l’exercice de l’activité commerciale autorisée.

ARTICLE 2 — DURÉE ET PRISE D’EFFET
Le présent bail prend effet le {{date_debut}} et s’achève le {{date_fin}}, sous réserve des conditions de renouvellement ou de résiliation prévues par la réglementation municipale en vigueur.

ARTICLE 3 — LOYER MENSUEL ET MODALITÉS DE RÈGLEMENT
Le présent bail est consenti et accepté moyennant un loyer mensuel fixé à {{loyer_mensuel}} FCFA, payable aux échéances fixées par l’Administration Municipale. Tout retard ou défaut de paiement expose le Preneur aux mesures prévues par le règlement municipal.

ARTICLE 4 — OBLIGATIONS DU PRENEUR
Le Preneur s’engage à :
- occuper paisiblement les lieux et maintenir le local « {{local_nom}} » (réf. #{{local_id}}) en bon état d’entretien, de sécurité et de salubrité ;
- ne pas céder ni sous-louer tout ou partie du local sans l’autorisation écrite préalable du Bailleur ;
- respecter les arrêtés municipaux, les règles d’occupation du domaine/patrimoine municipal et les horaires d’exploitation.

ARTICLE 5 — RÉSILIATION ET RESTITUTION DES LIEUX
À l’expiration du terme fixé au {{date_fin}} ou en cas de résiliation anticipée, le Preneur s’engage à libérer le local « {{local_nom}} » et à en restituer les clés après état des lieux contradictoire.

Fait en deux exemplaires originaux, le {{date_edition}}.`;
