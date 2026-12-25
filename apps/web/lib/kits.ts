import type { StaticImageData } from 'next/image';
import delBadge from '@/kit/badge-del.webp';
import delMediumBadge from '@/kit/badge-del-medium.webp';
import delSmallBadge from '@/kit/badge-del-small.webp';
import hawBadge from '@/kit/badge-haw.webp';
import hawMediumBadge from '@/kit/badge-haw-medium.webp';
import hawSmallBadge from '@/kit/badge-haw-small.webp';
import panBadge from '@/kit/badge-pan.webp';
import panMediumBadge from '@/kit/badge-pan-medium.webp';
import panSmallBadge from '@/kit/badge-pan-small.webp';
import sumBadge from '@/kit/badge-sum.webp';
import sumMediumBadge from '@/kit/badge-sum-medium.webp';
import sumSmallBadge from '@/kit/badge-sum-small.webp';
import delCloth from '@/kit/cloth-del.webp';
import delPhoneCloth from '@/kit/cloth-del-phone.webp';
import hawCloth from '@/kit/cloth-haw.webp';
import hawPhoneCloth from '@/kit/cloth-haw-phone.webp';
import panCloth from '@/kit/cloth-pan.webp';
import panPhoneCloth from '@/kit/cloth-pan-phone.webp';
import sumCloth from '@/kit/cloth-sum.webp';
import sumPhoneCloth from '@/kit/cloth-sum-phone.webp';
import delShirt from '@/kit/shirt-del.webp';
import hawShirt from '@/kit/shirt-haw.webp';
import panShirt from '@/kit/shirt-pan.webp';
import sumShirt from '@/kit/shirt-sum.webp';

/** The pictures of what a team wears. Its colours are in globals.css, under data-team. */
interface Kit {
  cloth: StaticImageData;
  /** The part of the cloth that fits on a phone. */
  phoneCloth: StaticImageData;
  shirt: StaticImageData;
  /** The same badge in three sizes. */
  badges: StaticImageData[];
}

const KITS: Record<string, Kit> = {
  HAW: {
    cloth: hawCloth,
    phoneCloth: hawPhoneCloth,
    shirt: hawShirt,
    badges: [hawSmallBadge, hawMediumBadge, hawBadge],
  },
  PAN: {
    cloth: panCloth,
    phoneCloth: panPhoneCloth,
    shirt: panShirt,
    badges: [panSmallBadge, panMediumBadge, panBadge],
  },
  DEL: {
    cloth: delCloth,
    phoneCloth: delPhoneCloth,
    shirt: delShirt,
    badges: [delSmallBadge, delMediumBadge, delBadge],
  },
  SUM: {
    cloth: sumCloth,
    phoneCloth: sumPhoneCloth,
    shirt: sumShirt,
    badges: [sumSmallBadge, sumMediumBadge, sumBadge],
  },
};

export const kitOf = (team: string): Kit => KITS[team] ?? KITS.HAW!;
