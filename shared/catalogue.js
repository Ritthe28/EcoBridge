export const categoryList = [
  ['Mobile phones', 'phones', 100, 'Smartphones, feature phones'],
  ['Laptops', 'laptops', 80, 'Laptops, notebooks, netbooks'],
  ['Desktop computers', 'computers', 60, 'Desktop towers, monitors'],
  ['Tablets', 'tablets', 70, 'Tablets, e-readers'],
  ['Batteries', 'batteries', 40, 'Household and device batteries'],
  ['Chargers and cables', 'cables', 25, 'Adapters, USB cables, power cords'],
  ['Televisions', 'televisions', 30, 'LCD and LED televisions'],
  ['Printers', 'printers', 35, 'Printers, scanners, multifunction devices'],
  ['Electronic accessories', 'accessories', 30, 'Keyboards, mice, headphones'],
  ['Household electronic appliances', 'appliances', 25, 'Small kitchen and household electronics'],
  ['Computer components', 'components', 45, 'Circuit boards, RAM, hard drives'],
  ['Other electronic waste', 'other', 20, 'Cameras, remotes and small gadgets']
].map(([name, key, pointsPerKg, items]) => ({
  name, key, pointsPerKg, acceptedItems: items.split(', '),
  description: 'Responsible recycling for ' + items.toLowerCase() + '.',
  image: { url: '/images/categories/' + key + '.webp' }
}));
