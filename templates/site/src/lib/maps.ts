/**
 * A map search for a place, which phones open in their maps app (no map iframe or script on the
 * page). Used by the map card, the contact address and the phone bar's Directions button.
 */
export const mapsUrl = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
