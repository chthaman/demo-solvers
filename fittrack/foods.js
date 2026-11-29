// Approximate calories (kcal) and protein (g) per one unit. Values are typical home/restaurant
// portions in Bangalore. Edit or add your own foods in the app (they are saved as "My foods").
const FOODS = [
  // Breakfast / tiffin
  ['Idli', 'piece', 58, 2], ['Plain dosa', 'piece', 170, 4], ['Masala dosa', 'piece', 380, 7],
  ['Set dosa', 'piece', 120, 3], ['Rava dosa', 'piece', 210, 4], ['Ragi dosa', 'piece', 140, 4],
  ['Neer dosa', 'piece', 80, 1.5], ['Pesarattu', 'piece', 180, 9], ['Uttapam', 'piece', 220, 6],
  ['Medu vada', 'piece', 135, 4], ['Upma', 'cup (200g)', 250, 6], ['Rava kesari', 'cup (150g)', 380, 4],
  ['Poha', 'cup (150g)', 250, 5], ['Khara bath', 'cup (200g)', 280, 6], ['Chow chow bath', 'plate', 550, 8],
  ['Pongal (ven)', 'cup (200g)', 300, 8], ['Bisi bele bath', 'cup (250g)', 350, 10], ['Akki roti', 'piece', 180, 3],
  ['Ragi mudde', 'ball (150g)', 250, 6], ['Ragi malt (with milk)', 'glass', 180, 7], ['Puri', 'piece', 100, 2],
  ['Chapati / roti', 'piece', 100, 3], ['Phulka (no ghee)', 'piece', 75, 2.5], ['Paratha (plain)', 'piece', 200, 4],
  ['Aloo paratha', 'piece', 290, 6], ['Paneer paratha', 'piece', 320, 11],
  // Rice
  ['White rice (cooked)', 'cup (160g)', 205, 4], ['Brown rice (cooked)', 'cup (160g)', 215, 5],
  ['Curd rice', 'cup (200g)', 250, 7], ['Lemon rice', 'cup (200g)', 300, 5], ['Tamarind rice (puliyogare)', 'cup (200g)', 330, 5],
  ['Tomato rice', 'cup (200g)', 290, 5], ['Vegetable pulao', 'cup (200g)', 300, 6], ['Ghee rice', 'cup (200g)', 380, 5],
  ['Chicken biryani', 'plate (350g)', 600, 28], ['Mutton biryani', 'plate (350g)', 680, 30], ['Veg biryani', 'plate (300g)', 450, 10],
  ['Donne biryani (chicken)', 'plate (350g)', 620, 28], ['Egg fried rice', 'plate (300g)', 480, 14],
  // Curries / sides
  ['Sambar', 'bowl (200ml)', 130, 6], ['Rasam', 'bowl (200ml)', 60, 2], ['Coconut chutney', 'tbsp x2 (40g)', 90, 1.5],
  ['Dal tadka', 'bowl (200g)', 200, 10], ['Dal makhani', 'bowl (200g)', 330, 12], ['Rajma', 'bowl (200g)', 240, 12],
  ['Chole', 'bowl (200g)', 260, 12], ['Palya (veg stir fry)', 'bowl (150g)', 120, 3], ['Avial', 'bowl (150g)', 160, 3],
  ['Paneer butter masala', 'bowl (200g)', 420, 16], ['Palak paneer', 'bowl (200g)', 300, 15], ['Mixed veg curry', 'bowl (200g)', 180, 4],
  ['Chicken curry', 'bowl (200g)', 300, 26], ['Butter chicken', 'bowl (200g)', 440, 28], ['Chicken kebab / tandoori', 'piece (leg)', 220, 26],
  ['Fish curry', 'bowl (200g)', 250, 24], ['Fish fry', 'piece (100g)', 220, 20], ['Egg curry (2 eggs)', 'bowl', 280, 14],
  ['Boiled egg', 'piece', 75, 6.5], ['Omelette (2 eggs)', 'piece', 190, 13], ['Egg bhurji (2 eggs)', 'plate', 220, 13],
  ['Plain curd / dahi', 'cup (200g)', 120, 7], ['Buttermilk (majjige)', 'glass', 40, 2], ['Raita', 'bowl (100g)', 70, 3],
  ['Papad (roasted)', 'piece', 35, 2], ['Pickle', 'tsp', 30, 0],
  // Snacks / street food
  ['Masala vada / bonda', 'piece', 150, 4], ['Samosa', 'piece', 260, 4], ['Bajji (mirchi)', 'piece', 150, 2],
  ['Pani puri', 'plate (6)', 200, 3], ['Masala puri', 'plate', 300, 7], ['Bhel puri', 'plate', 250, 5],
  ['Pav bhaji', 'plate (2 pav)', 450, 10], ['Vada pav', 'piece', 290, 6], ['Gobi manchurian', 'plate (200g)', 380, 6],
  ['Maggi / instant noodles', 'pack', 350, 8], ['Mysore pak', 'piece', 200, 2], ['Gulab jamun', 'piece', 150, 2],
  ['Jalebi', 'piece (50g)', 150, 1], ['Chakli / murukku', 'piece', 70, 1], ['Mixture / namkeen', 'handful (30g)', 160, 4],
  ['Biscuits (Marie)', 'piece', 25, 0.5], ['Banana chips', 'handful (30g)', 155, 1],
  // Drinks
  ['Filter coffee (milk+sugar)', 'cup', 90, 3], ['Tea (milk+sugar)', 'cup', 80, 2.5], ['Black coffee', 'cup', 5, 0],
  ['Tender coconut water', 'glass', 45, 1], ['Fresh juice (no sugar)', 'glass', 110, 1], ['Lassi (sweet)', 'glass', 250, 8],
  ['Milk (toned)', 'glass (250ml)', 145, 8], ['Soft drink', 'can (330ml)', 140, 0], ['Beer', 'pint', 210, 2],
  // Fruit
  ['Banana', 'piece', 105, 1.3], ['Apple', 'piece', 95, 0.5], ['Papaya', 'cup', 60, 0.7], ['Mango', 'piece', 200, 2.8],
  ['Guava', 'piece', 70, 2.6], ['Watermelon', 'cup', 45, 1], ['Orange', 'piece', 60, 1.2], ['Grapes', 'cup', 100, 1],
  ['Pomegranate', 'cup', 145, 3], ['Sprouts salad', 'bowl (150g)', 150, 10], ['Cucumber/carrot salad', 'bowl', 50, 1.5],
  // Western / health
  ['Oats (dry)', '40g', 150, 5], ['Oats with milk', 'bowl', 260, 12], ['Overnight oats', 'jar', 320, 14],
  ['Millet (cooked, foxtail/little)', 'cup (160g)', 200, 5], ['Millet upma', 'cup (200g)', 230, 6], ['Quinoa (cooked)', 'cup (180g)', 220, 8],
  ['Muesli (no sugar)', '50g', 180, 5], ['Brown bread', 'slice', 70, 3], ['Peanut butter', 'tbsp', 95, 4],
  ['Greek yogurt (plain)', 'cup (100g)', 70, 9], ['Greek yogurt (flavoured)', 'cup (100g)', 110, 8], ['Skyr / high-protein yogurt', 'cup (140g)', 110, 15],
  ['Whey protein shake (water)', 'scoop', 120, 24], ['Whey protein shake (milk)', 'scoop + 250ml', 265, 32], ['Plant protein shake', 'scoop', 130, 20],
  ['Protein bar', 'bar (60g)', 220, 20], ['Protein bar (small)', 'bar (40g)', 150, 10], ['Almonds', '10 pieces', 70, 2.5],
  ['Walnuts', '5 halves', 65, 1.5], ['Roasted chana', 'handful (30g)', 110, 6], ['Makhana (roasted)', 'cup (30g)', 105, 3],
  ['Paneer (raw)', '100g', 265, 18], ['Tofu', '100g', 80, 8], ['Grilled chicken breast', '100g', 165, 31],
  ['Sandwich (veg, grilled)', 'piece', 280, 8], ['Pizza', 'slice', 285, 12], ['Burger', 'piece', 450, 20],
];
