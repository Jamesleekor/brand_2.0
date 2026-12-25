/** 그림은 GitHub(brand-assets/Arcade/006_Fishing)에서 받는다. 버튼·게이지 같은 작은 부품과 항해사 전신 그림만 웹앱에 들어 있다. */
export const ART = 'https://jamesleekor.github.io/brand-assets/Arcade/006_Fishing';
/** 웹앱은 /brand_2.0/ 아래에서 열리므로 앞 주소를 꼭 붙인다 */
const LOCAL = `${import.meta.env.BASE_URL}assets/bigcatch`;
export const UI_DIR = `${LOCAL}/ui`;
const FISH: Record<string, string> = {jeon: 'FISH-101-Horse-Mackerel', jeoneo: 'FISH-102-Gizzard-Shad', jeong: 'FISH-103-Sardine', godeu: 'FISH-104-Mackerel', hak: 'FISH-105-Halfbeak', nol: 'FISH-106-Rainbow-Wrasse', dom: 'FISH-107-Red-Seabream', gam: 'FISH-108-Black-Seabream', dol: 'FISH-109-Striped-Beakfish', clown: 'FISH-110-Clownfish', butter: 'FISH-111-Butterflyfish', gasi: 'FISH-112-Porcupinefish', gold: 'FISH-113-Golden-Fish', king: 'FISH-114-Anchovy-King', carp: 'FISH-115-Dragon-Gate-Carp', munyo: 'FISH-116-Munyo-Winged-Fish', squid: 'FISH-201-Squid', bol: 'FISH-202-Rockfish', jwi: 'FISH-203-Filefish', bang: 'FISH-204-Yellowtail', sam: 'FISH-205-Spanish-Mackerel', nong: 'FISH-206-Sea-Bass', ray: 'FISH-207-Stingray', nub: 'FISH-208-Flounder', gal: 'FISH-209-Hairtail', sun: 'FISH-210-Sunfish', hwang: 'FISH-211-Swordfish', lion: 'FISH-212-Lionfish', yeon: 'FISH-213-Salmon-of-Wisdom', hara: 'FISH-214-Hara-Ten-Bodies', imugi: 'FISH-215-Imugi', isle: 'FISH-216-Island-Fish', angl: 'FISH-301-Anglerfish', sbn: 'FISH-302-Lanternfish', ax: 'FISH-303-Hatchetfish', oar: 'FISH-304-Oarfish', pel: 'FISH-305-Gulper-Eel', jur: 'FISH-306-Frilled-Shark', giant: 'FISH-307-Giant-Squid', magui: 'FISH-308-Goblin-Shark', mega: 'FISH-309-Megamouth-Shark', barrel: 'FISH-310-Barreleye', dumbo: 'FISH-311-Dumbo-Octopus', vamp: 'FISH-312-Vampire-Squid', blob: 'FISH-313-Blobfish', pino: 'FISH-314-Terrible-Shark', kun: 'FISH-315-Kun', kraken: 'FISH-316-Kraken'};
const SEA = ['BG-Harbor', 'BG-1-Sunny-Coast', 'BG-2-Sunset-Sea', 'BG-3-Moonlit-Deep'];
const BOAT: Record<string, string> = { row: 'BOAT-1-Rowboat', sail: 'BOAT-2-Sailboat', work: 'BOAT-3-Fishing-Boat', star: 'BOAT-4-Star-Galleon' };
const ROD: Record<string, string> = { oak: 'ROD-1-Oak', wind: 'ROD-2-Wind', star: 'ROD-3-Starlight', moon: 'ROD-4-Moonlight', king: 'ROD-5-Dragon-King' };
const ICON: Record<string, string> = { bait: 'ICON-1-Bait', cargo: 'ICON-2-Cargo', market: 'ICON-3-Market', flag: 'ICON-4-Departure', book: 'ICON-5-Fish-Book', trophy: 'ICON-6-Trophy' };

export const fishThumb = (k: string) => `${ART}/thumb/${FISH[k]}.webp`;
export const fishFull = (k: string) => `${ART}/${FISH[k]}.webp`;
export const seaImage = (z: number) => `${ART}/bg/${SEA[z]}.webp`;
export const boatImage = (k: string) => `${ART}/boat/${BOAT[k]}.webp`;
export const rodImage = (k: string) => `${ART}/rod/${ROD[k]}.webp`;
export const iconImage = (k: string) => `${ART}/icon/${ICON[k]}.webp`;
export const navImage = (k: string) => `${LOCAL}/${k}.webp`;

/** 배 위의 항해사 자세 4장(기다리기, 당기기, 기쁨, 아쉬움). w·h 그림 크기, ax 몸 가운데, grip 낚싯대를 쥔 손 자리 */
const pose = (n: string) => ['1-Wait', '2-Pull', '3-Joy', '4-Sad'].map((p) => `${ART}/navigator/NAV-${n}-${p}.webp`);
export const NAV_POSE: Record<string, { src: string[]; w: number; h: number; ax: number; grip: number[][] }> = {
  crew: { src: pose('Rookie'), w: 519, h: 546, ax: 258, grip: [[81, 309], [146, 286]] },
  haeroo: { src: pose('Haeroo'), w: 473, h: 503, ax: 173, grip: [[105, 265], [120, 245]] },
  kyle: { src: pose('Kyle'), w: 352, h: 449, ax: 181, grip: [[35, 242], [119, 214]] },
  yustina: { src: pose('Yustina'), w: 409, h: 489, ax: 190, grip: [[58, 252], [73, 241]] },
};
