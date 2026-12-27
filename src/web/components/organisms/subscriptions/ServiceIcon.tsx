import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import {
  type SimpleIcon,
  si1password,
  siApple,
  siApplemusic,
  siAppletv,
  siAudible,
  siBitwarden,
  siClaude,
  siCloudflare,
  siCrunchyroll,
  siDeezer,
  siDigitalocean,
  siDiscord,
  siDropbox,
  siDuolingo,
  siElevenlabs,
  siFigma,
  siGithub,
  siGithubcopilot,
  siGodaddy,
  siGoogle,
  siGoogledrive,
  siGooglegemini,
  siHbo,
  siHbomax,
  siHostinger,
  siIcloud,
  siJetbrains,
  siNamecheap,
  siNetflix,
  siNetlify,
  siNordvpn,
  siNotion,
  siParamountplus,
  siPatreon,
  siPerplexity,
  siPlaystation,
  siProton,
  siSpotify,
  siSteam,
  siStrava,
  siSupabase,
  siTelegram,
  siTidal,
  siTwitch,
  siVercel,
  siYoutube,
  siZoom,
} from "simple-icons";

const BRANDS = [
  si1password,
  siApple,
  siApplemusic,
  siAppletv,
  siAudible,
  siBitwarden,
  siClaude,
  siCloudflare,
  siCrunchyroll,
  siDeezer,
  siDigitalocean,
  siDiscord,
  siDropbox,
  siDuolingo,
  siElevenlabs,
  siFigma,
  siGithub,
  siGithubcopilot,
  siGodaddy,
  siGoogle,
  siGoogledrive,
  siGooglegemini,
  siHbo,
  siHbomax,
  siHostinger,
  siIcloud,
  siJetbrains,
  siNamecheap,
  siNetflix,
  siNetlify,
  siNordvpn,
  siNotion,
  siParamountplus,
  siPatreon,
  siPerplexity,
  siPlaystation,
  siProton,
  siSpotify,
  siSteam,
  siStrava,
  siSupabase,
  siTelegram,
  siTidal,
  siTwitch,
  siVercel,
  siYoutube,
  siZoom,
];

const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, " ")} `;

const BRANDS_BY_SPECIFICITY = BRANDS.map((icon) => ({ icon, match: words(icon.title) })).sort(
  (a, b) => b.match.length - a.match.length,
);

export function findBrand(name: string): SimpleIcon | undefined {
  const haystack = words(name);
  return BRANDS_BY_SPECIFICITY.find((brand) => haystack.includes(brand.match))?.icon;
}

function isLight(hex: string) {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((start) =>
    Number.parseInt(hex.slice(start, start + 2), 16),
  );
  return 0.299 * red + 0.587 * green + 0.114 * blue > 170;
}

function seriesColor(name: string) {
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  return `var(--series-${(sum % 8) + 1})`;
}

export function ServiceIcon({ name, className }: { name: string; className?: string }) {
  const { secret } = useI18n();
  const shown = secret(name);
  const brand = shown === name ? findBrand(name) : undefined;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-[30%] font-semibold text-sm text-white ring-1 ring-border",
        brand && isLight(brand.hex) && "text-black",
        className,
      )}
      style={{ backgroundColor: brand ? `#${brand.hex}` : seriesColor(shown) }}
    >
      {brand ? (
        <svg viewBox="0 0 24 24" className="size-3/5 fill-current" aria-hidden="true">
          <path d={brand.path} />
        </svg>
      ) : (
        shown.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}
