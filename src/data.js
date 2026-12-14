// Fictional trip and fictional passport. City coordinates are real (lon, lat).

export const PASSPORT = {
  state: "FEDERATION OF ELSEWHERE",
  doc: "TRAVEL DOCUMENT",
};

export const FLIGHT = {
  airline: "ELSEWHERE AIR",
  no: "PX 418",
  from: { code: "BER", city: "Berlin" },
  to: { code: "LIS", city: "Lisbon" },
  gate: "B14",
  seat: "21A",
  boards: "06:40",
  dep: "07:10",
  arr: "09:55",
};

export const DAYS = [
  { date: "03 MAY", city: "Lisbon" },
  { date: "04 MAY", city: "Lisbon" },
  { date: "05 MAY", city: "Porto" },
  { date: "06 MAY", city: "Madrid" },
  { date: "07 MAY", city: "Barcelona" },
  { date: "08 MAY", city: "Marseille" },
  { date: "09 MAY", city: "Milan" },
  { date: "10 MAY", city: "Berlin" },
];
export const ACTIVE_DAY = 3; // Madrid: the "tent" UI shows the middle of the trip

// route for the globe arc
export const ROUTE = [
  [13.40, 52.52], // Berlin
  [-9.14, 38.72], // Lisbon
  [-8.61, 41.15], // Porto
  [-3.70, 40.42], // Madrid
  [2.17, 41.39], // Barcelona
  [5.37, 43.30], // Marseille
  [9.19, 45.46], // Milan
  [13.40, 52.52], // Berlin
];

// u/v = position on the right half (0…1 from the spine), rot in degrees.
// Two columns (even, per HIG) inside the right page, clear of the control column on the trailing edge.
export const STAMPS = [
  { city: "LISBOA", code: "LIS", date: "03.05.27", shape: "circle", ink: "#1f3266", u: 0.22, v: 0.20, rot: -12 },
  { city: "PORTO", code: "OPO", date: "05.05.27", shape: "rect", ink: "#7b1e2c", u: 0.62, v: 0.24, rot: 8 },
  { city: "MADRID", code: "MAD", date: "06.05.27", shape: "hex", ink: "#2c5a46", u: 0.22, v: 0.50, rot: 6 },
  { city: "BARCELONA", code: "BCN", date: "07.05.27", shape: "oval", ink: "#1f3266", u: 0.62, v: 0.53, rot: -7 },
  { city: "MARSEILLE", code: "MRS", date: "08.05.27", shape: "rect", ink: "#7b1e2c", u: 0.22, v: 0.80, rot: 4 },
  { city: "MILANO", code: "MXP", date: "09.05.27", shape: "circle", ink: "#2c5a46", u: 0.62, v: 0.80, rot: -16 },
];

// what the day panel shows for each day of the trip (fictional)
export const DAY_INFO = [
  { weather: "21° · sunny · sunset 20:52", plan: [["11:00", "Tram 28 to Alfama"], ["14:00", "Pastéis de Belém"], ["20:30", "Fado in Mouraria"]], stay: ["HOTEL", "Casa do Largo", "check-in 14:00"], next: ["TOMORROW", "Sintra day trip", "09:10 · Rossio"] },
  { weather: "20° · breezy · sunset 20:53", plan: [["09:10", "Train to Sintra"], ["12:30", "Pena Palace"], ["19:00", "Back in Lisbon"]], stay: ["HOTEL", "Casa do Largo", "night 2 of 2"], next: ["TOMORROW", "Train to Porto", "08:00 · Santa Apolónia"] },
  { weather: "17° · clouds · sunset 20:58", plan: [["11:00", "Livraria Lello"], ["15:00", "Port cellars, Gaia"], ["20:00", "Ribeira at dusk"]], stay: ["HOTEL", "Rua das Flores 12", "check-in 15:00"], next: ["TOMORROW", "Flight to Madrid", "09:40 · OPO"] },
  { weather: "18° · clear · sunset 21:14", plan: [["10:00", "Museo del Prado"], ["13:30", "Mercado de San Miguel"], ["21:14", "Sunset · Templo de Debod"]], stay: ["HOTEL", "Casa Lavapiés", "check-in 15:00"], next: ["TOMORROW", "Train to Barcelona", "08:30 · coach 4"] },
  { weather: "22° · sunny · sunset 20:58", plan: [["11:00", "Sagrada Família"], ["16:00", "El Born"], ["21:00", "Barceloneta"]], stay: ["HOTEL", "Gràcia Rooms", "check-in 14:00"], next: ["TOMORROW", "Flight to Marseille", "10:15 · BCN"] },
  { weather: "23° · mistral · sunset 20:59", plan: [["12:00", "Vieux-Port"], ["15:00", "Calanque de Sormiou"], ["20:00", "Bouillabaisse"]], stay: ["HOTEL", "Le Panier 7", "check-in 15:00"], next: ["TOMORROW", "Train to Milan", "07:50 · St-Charles"] },
  { weather: "19° · haze · sunset 20:47", plan: [["10:30", "Duomo rooftops"], ["14:00", "Brera"], ["19:30", "Navigli aperitivo"]], stay: ["HOTEL", "Via Tortona 3", "check-in 14:00"], next: ["TOMORROW", "Flight home", "16:40 · MXP"] },
  { weather: "15° · showers · sunset 20:52", plan: [["16:40", "PX 419 · MXP → BER"], ["18:52", "Landed"], ["20:00", "Home"]], stay: ["HOME", "Berlin", "unpack"], next: ["NEXT", "Plan another trip", "+"] },
];

// the day behind each stamp, opened by tapping it (photo is drawn procedurally)
export const MEMORIES = {
  LIS: { place: "Alfama, 03 May", note: "Lost on purpose. Every street ends at the river.", spend: [["Food", 34], ["Tram", 6], ["Fado", 25]], sky: ["#f4a35f", "#2e4a74"] },
  OPO: { place: "Ribeira, 05 May", note: "Port at four, the bridge lit up at nine.", spend: [["Food", 29], ["Cellar tour", 18], ["Metro", 4]], sky: ["#e9b98a", "#3b4f6b"] },
  MAD: { place: "Templo de Debod, 06 May", note: "The whole city came out for the sunset.", spend: [["Food", 41], ["Prado", 15], ["Metro", 5]], sky: ["#ff9a5a", "#4a2f5c"] },
  BCN: { place: "Barceloneta, 07 May", note: "Sand still in the shoes on the flight out.", spend: [["Food", 37], ["Sagrada Família", 26], ["Bike", 8]], sky: ["#ffc27a", "#2a6a8a"] },
  MRS: { place: "Vieux-Port, 08 May", note: "Fish soup at the harbour, mistral all afternoon.", spend: [["Food", 38], ["Boat to the calanques", 12], ["Museum", 9]], sky: ["#ffb36b", "#1e5a86"], photo: "/memories/marseille.jpg" },
  MXP: { place: "Navigli, 09 May", note: "One more aperitivo before home.", spend: [["Food", 33], ["Duomo", 15], ["Tram", 4]], sky: ["#f0a070", "#3a3f6a"] },
};
// the last stamp: pressed onto the outer screen at home ("Close the trip"), then shown in the archive
export const ENTRY_STAMP = { city: "BER · ENTRY", code: "BERLIN", date: "10.05.27", shape: "rect", ink: "#7b1e2c", u: 0.42, v: 0.36, rot: 9 };
// the flight home, as the day panel lists it for 10 May
export const HOME_FLIGHT = { no: "PX 419", landed: "18:52", belt: "4", status: "18:58" };
export const ARRIVAL = { city: "Marseille", code: "MRS", time: "14:05" }; // the stamp that presses in on screen
