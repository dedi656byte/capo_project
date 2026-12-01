'use strict';

// Menu d'exemple chargé une seule fois, au premier démarrage sur une base vide.
// [id, catégorie, nom, description, prix FCFA, à la une]
const RAW = [
  ['d01', 'Entrées', 'Alloco sauce piment', 'Bananes plantains frites, oignons et sauce pimentée maison.', 1500, false],
  ['d02', 'Entrées', 'Salade d’avocat et crevettes', 'Avocat du jour, crevettes décortiquées, citron vert et oignon rouge.', 3000, false],
  ['d03', 'Entrées', 'Soupe de poisson épicée', 'Bouillon de poisson au gingembre et au piment, servi brûlant.', 2500, false],
  ['d04', 'Plats', 'Poulet kedjenou', 'Poulet fermier mijoté à l’étouffée avec aubergines et piment, servi avec attiéké ou riz.', 6500, true],
  ['d05', 'Plats', 'Attiéké poisson braisé', 'Dorade braisée au feu de bois, oignons, tomates, piment et attiéké.', 7000, true],
  ['d06', 'Plats', 'Foutou sauce graine', 'Foutou banane et sauce graine de palme, viande de bœuf et poisson fumé.', 5500, false],
  ['d07', 'Plats', 'Garba', 'Thon frit, attiéké, oignons et piment. Le classique du déjeuner.', 2500, false],
  ['d08', 'Plats', 'Riz sauce arachide', 'Riz blanc et sauce arachide mijotée au poulet.', 4500, false],
  ['d09', 'Grillades', 'Choukouya de mouton', 'Mouton grillé au charbon, oignons, piment et épices, à la façon des maquis.', 7500, true],
  ['d10', 'Grillades', 'Poulet braisé', 'Demi-poulet mariné, braisé au feu de bois, avec alloco ou attiéké.', 5500, false],
  ['d11', 'Grillades', 'Brochettes de bœuf', 'Cinq brochettes marinées, oignons et piment.', 3500, false],
  ['d12', 'Grillades', 'Gambas grillées', 'Six gambas, beurre à l’ail et citron.', 9000, false],
  ['d13', 'Desserts', 'Bananes flambées', 'Bananes plantains mûres, rhum et sucre roux.', 2500, false],
  ['d14', 'Desserts', 'Gâteau de manioc à la noix de coco', 'Gâteau fondant au manioc râpé et à la noix de coco.', 2000, false],
  ['d15', 'Desserts', 'Salade de fruits tropicaux', 'Ananas, mangue, papaye et fruit de la passion.', 2000, false],
  ['d16', 'Boissons', 'Bissap', 'Infusion froide de fleurs d’hibiscus, menthe et sucre de canne.', 1000, false],
  ['d17', 'Boissons', 'Jus de gingembre', 'Gingembre pressé, citron et un peu de sucre.', 1000, false],
  ['d18', 'Boissons', 'Jus d’ananas frais', 'Pressé à la commande.', 1500, false],
  ['d19', 'Boissons', 'Bière locale 65 cl', 'Bouteille de 65 cl, bien fraîche.', 1500, false],
  ['d20', 'Boissons', 'Eau minérale', 'Plate, 1,5 litre.', 1000, false]
];

module.exports = RAW.map((r, i) => ({
  id: r[0],
  category: r[1],
  name: r[2],
  description: r[3],
  price: r[4],
  featured: r[5],
  available: true,
  sort: (i + 1) * 10
}));
