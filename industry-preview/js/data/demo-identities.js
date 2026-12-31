// Fictional identities used only in the isolated showroom.
export const demoIdentities = Object.freeze({
  grocery: { tagline: 'Grocery store', operator: 'Meera' },
  oil: { tagline: 'Oil mill', operator: 'Anand' },
  cosmetics: { tagline: 'Beauty store', operator: 'Priya' },
  clothing: { tagline: 'Clothing retail', operator: 'Divya' },
  drone: { tagline: 'Drone accessories', operator: 'Vivek' },
  computer: { tagline: 'PC hardware', operator: 'Arjun' },
  wholesale: { tagline: 'Computer wholesale', operator: 'Suresh' },
  refurbished: { tagline: 'Refurbished servers', operator: 'Vijay' },
  restaurant: { tagline: 'Restaurant', operator: 'Rishi' },
  dailymart: { tagline: 'Supermarket', operator: 'Meena' },
  villagefresh: { tagline: 'Dry fruits & nuts', operator: 'Karthik' }
});
export function demoIdentity(industry) {
  return Object.hasOwn(demoIdentities, industry) ? demoIdentities[industry] : demoIdentities.grocery;
}
