const P: [f64; 5] = [
    0.166_666_666_666_666_02,
    -0.002_777_777_777_701_559_3,
    6.613_756_321_437_934e-5,
    -1.653_390_220_546_525_2e-6,
    4.138_136_797_057_238_5e-8,
];
const LOG: [f64; 6] = [
    0.599_999_999_999_994_6,
    0.428_571_428_578_550_2,
    0.333_333_329_818_377_43,
    0.272_728_123_808_534,
    0.230_660_745_775_561_75,
    0.206_975_017_800_338_42,
];
const LN2_HIGH: f64 = 0.693_147_180_369_123_8;
const LN2_LOW: f64 = 1.908_214_929_270_587_7e-10;
const ONE_OVER_LN2: f64 = core::f64::consts::LOG2_E;
const LG2: f64 = core::f64::consts::LN_2;
const LG2_HIGH: f64 = 0.693_147_182_464_599_6;
const LG2_LOW: f64 = -1.904_654_299_957_768e-9;
const CP: f64 = 0.961_796_693_925_975_6;
const CP_HIGH: f64 = 0.961_796_700_954_437_3;
const CP_LOW: f64 = -7.028_461_650_952_758e-9;
const HALF_LOG_HIGH: f64 = 0.584_962_487_220_764_2;
const HALF_LOG_LOW: f64 = 1.350_039_202_129_749e-8;
const LARGEST_EXPONENT: f64 = 709.782_712_893_384;
const SMALLEST_EXPONENT: f64 = -745.133_219_101_941_1;
const ONE: i64 = 0x3ff0_0000;
const FRACTION: i64 = 0x000f_ffff;

fn high(value: f64) -> i64 {
    i64::from(
        (value.to_bits() >> 32)
            .to_le_bytes()
            .first_chunk()
            .map_or(0, |half| i32::from_le_bytes(*half)),
    )
}

fn from_high(word: i64) -> f64 {
    f64::from_bits(word.cast_unsigned() << 32)
}

const fn cut(value: f64) -> f64 {
    f64::from_bits(value.to_bits() & 0xffff_ffff_0000_0000)
}

const fn scaled(value: f64, twos: i64) -> f64 {
    f64::from_bits(value.to_bits().wrapping_add_signed(twos << 52))
}

const fn tail(value: f64, square: f64) -> f64 {
    let [one, two, three, four, five] = P;
    value - square * (one + square * (two + square * (three + square * (four + square * five))))
}

fn nearest_whole(value: f64) -> i32 {
    let is_negative = value < 0.0;
    let size = if is_negative { -value } else { value };
    let count = (0..11).rev().fold(0, |count, bit| {
        let more = count | (1 << bit);
        if f64::from(more) <= size + 0.5 {
            more
        } else {
            count
        }
    });
    if is_negative { -count } else { count }
}

#[must_use]
pub fn exp(value: f64) -> f64 {
    let size = high(value) & 0x7fff_ffff;
    if value > LARGEST_EXPONENT || value < SMALLEST_EXPONENT {
        return if value > 0.0 { f64::INFINITY } else { 0.0 };
    }
    if size < 0x3e30_0000 {
        return 1.0 + value;
    }
    if size <= 0x3fd6_2e42 {
        let c = tail(value, value * value);
        return 1.0 - ((value * c) / (c - 2.0) - value);
    }
    if value.to_bits() == 1.0_f64.to_bits() {
        return core::f64::consts::E;
    }
    let sign = if value < 0.0 { -1 } else { 1 };
    raised(
        value,
        if size < 0x3ff0_a2b2 {
            sign
        } else {
            nearest_whole(ONE_OVER_LN2 * value)
        },
    )
}

fn raised(value: f64, twos: i32) -> f64 {
    let (above, below) = (
        value - f64::from(twos) * LN2_HIGH,
        f64::from(twos) * LN2_LOW,
    );
    let rest = above - below;
    let c = tail(rest, rest * rest);
    let share = 1.0 - ((below - (rest * c) / (2.0 - c)) - above);
    if twos >= -1021 {
        scaled(share, i64::from(twos))
    } else {
        scaled(share, i64::from(twos) + 1000) * f64::from_bits(0x0170_0000_0000_0000)
    }
}

struct Pair {
    high: f64,
    low: f64,
}

struct Interval {
    twos: i64,
    word: i64,
    is_upper: bool,
}

const fn interval(word: i64) -> Interval {
    let (twos, fraction) = ((word >> 20) - 0x3ff, word & FRACTION);
    let near_one = fraction | ONE;
    match fraction {
        ..=0x3_988e => Interval {
            twos,
            word: near_one,
            is_upper: false,
        },
        0x3_988f..0xb_b67a => Interval {
            twos,
            word: near_one,
            is_upper: true,
        },
        _ => Interval {
            twos: twos + 1,
            word: near_one - 0x0010_0000,
            is_upper: false,
        },
    }
}

fn log_of_ratio(share: f64, word: i64, (middle, shift): (f64, i64)) -> Pair {
    let above = share - middle;
    let over = 1.0 / (share + middle);
    let ratio = above * over;
    let ratio_high = cut(ratio);
    let sum_high = from_high(((word >> 1) | 0x2000_0000) + 0x0008_0000 + shift);
    let sum_low = share - (sum_high - middle);
    let ratio_low = over * ((above - ratio_high * sum_high) - ratio_high * sum_low);
    let square = ratio * ratio;
    let [one, two, three, four, five, six] = LOG;
    let series = square
        * square
        * (one
            + square * (two + square * (three + square * (four + square * (five + square * six)))));
    let rest = series + ratio_low * (ratio_high + ratio);
    let square = ratio_high * ratio_high;
    let whole = cut(3.0 + square + rest);
    let part = rest - ((whole - 3.0) - square);
    let (big, small) = (ratio_high * whole, ratio_low * whole + part * ratio);
    let result = cut(big + small);
    Pair {
        high: result,
        low: small - (result - big),
    }
}

fn log2(base: f64) -> Pair {
    let Interval {
        twos,
        word,
        is_upper,
    } = interval(high(base));
    let share = f64::from_bits((base.to_bits() & 0xffff_ffff) | from_high(word).to_bits());
    let middle = if is_upper { (1.5, 1 << 18) } else { (1.0, 0) };
    let (from_high_part, from_low_part) = if is_upper {
        (HALF_LOG_HIGH, HALF_LOG_LOW)
    } else {
        (0.0, 0.0)
    };
    let Pair {
        high: p_high,
        low: p_low,
    } = log_of_ratio(share, word, middle);
    let z_high = CP_HIGH * p_high;
    let z_low = CP_LOW * p_high + p_low * CP + from_low_part;
    let exponent = i32::try_from(twos).map_or(0.0, f64::from);
    let result = cut(((z_high + z_low) + from_high_part) + exponent);
    Pair {
        high: result,
        low: z_low - (((result - exponent) - from_high_part) - z_high),
    }
}

struct Split {
    twos: i64,
    whole: f64,
}

fn whole_part(value: f64) -> Split {
    let word = high(value);
    let size = word & 0x7fff_ffff;
    if size <= 0x3fe0_0000 {
        return Split {
            twos: 0,
            whole: 0.0,
        };
    }
    let rounded = word + (0x0010_0000 >> ((size >> 20) - 0x3ff + 1));
    let places = ((rounded & 0x7fff_ffff) >> 20) - 0x3ff;
    let whole = from_high(rounded & 0xffff_ffff & !(FRACTION >> places));
    let twos = ((rounded & FRACTION) | 0x0010_0000) >> (20 - places);
    Split {
        twos: if word < 0 { -twos } else { twos },
        whole,
    }
}

#[must_use]
pub fn pow(base: f64, exponent: i32) -> f64 {
    match exponent {
        0 => return 1.0,
        1 => return base,
        2 => return base * base,
        -1 => return 1.0 / base,
        _ if base <= 0.0 => return if exponent > 0 { 0.0 } else { f64::INFINITY },
        _ if base.to_bits() == 1.0_f64.to_bits() => return 1.0,
        _ => {}
    }
    raised_to(base, f64::from(exponent))
}

#[must_use]
pub fn power(base: f64, exponent: f64) -> f64 {
    let whole = nearest_whole(exponent);
    if f64::from(whole).to_bits() == exponent.to_bits() || base <= 0.0 {
        return pow(base, whole);
    }
    if exponent.to_bits() == 0.5_f64.to_bits() {
        square_root(base)
    } else {
        raised_to(base, exponent)
    }
}

fn raised_to(base: f64, exponent: f64) -> f64 {
    let log = log2(base);
    let power = cut(exponent);
    let (p_low, p_high) = (
        (exponent - power) * log.high + exponent * log.low,
        power * log.high,
    );
    let Split { twos, whole } = whole_part(p_low + p_high);
    let p_high = p_high - whole;
    let near = cut(p_low + p_high);
    let (big, small) = (
        near * LG2_HIGH,
        (p_low - (near - p_high)) * LG2 + near * LG2_LOW,
    );
    let sum = big + small;
    let lost = small - (sum - big);
    let c = tail(sum, sum * sum);
    let ratio = (sum * c) / ((c - 2.0) - (lost + sum * lost));
    scaled(1.0 - (ratio - sum), twos)
}

fn square_root(value: f64) -> f64 {
    if value <= 0.0 {
        return 0.0;
    }
    let (word, exponent) = (
        value.to_bits() & 0x000f_ffff_ffff_ffff,
        value.to_bits() >> 52,
    );
    let is_odd = exponent % 2 == 0;
    let fraction = u128::from(word | 0x0010_0000_0000_0000) << if is_odd { 55 } else { 54 };
    let root = (0..54).rev().fold(0_u128, |root, bit| {
        let more = root | (1 << bit);
        if more * more <= fraction { more } else { root }
    });
    let mantissa = u64::try_from((root + 1) >> 1).unwrap_or(0);
    f64::from_bits((u64::midpoint(exponent, 1021) << 52).wrapping_add(mantissa))
}

#[must_use]
pub fn hypot(x: f64, y: f64) -> f64 {
    let (x, y) = (x.abs(), y.abs());
    let largest = x.max(y);
    if largest <= 0.0 {
        return 0.0;
    }
    let (sum, _) = [x, y].into_iter().fold((0.0, 0.0), |(sum, lost), side| {
        let share = side / largest;
        let more = share * share - lost;
        let next = sum + more;
        (next, (next - sum) - more)
    });
    square_root(sum) * largest
}

#[cfg(test)]
mod tests {
    use super::{exp, hypot, pow, power};

    #[test]
    fn exp_gives_the_bits_of_the_browser() {
        let cases = [
            (-0.05, 0x3fee_7078_b0a7_26a6_u64),
            (-0.15, 0x3feb_8aeb_7444_dce0),
            (-0.3, 0x3fe7_b4c8_69c3_7c05),
            (-0.45, 0x3fe4_6773_2747_2ea8),
            (-0.6, 0x3fe1_8fdd_6b96_04e4),
            (0.15, 0x3ff2_96df_80be_4122),
            (0.3, 0x3ff5_9905_8c8c_1a96),
            (0.45, 0x3ff9_17ce_84a9_93b4),
            (1.0, 0x4005_bf0a_8b14_5769),
            (-1.7, 0x3fc7_622c_78a9_8a07),
            (2.5, 0x4028_5d6f_d931_e0bb),
            (-7.25, 0x3f47_455f_e323_fafe),
            (0.0, 0x3ff0_0000_0000_0000),
        ];
        for (value, bits) in cases {
            assert_eq!(exp(value).to_bits(), bits, "exp({value})");
        }
    }

    #[test]
    fn pow_gives_the_bits_of_the_browser() {
        let cases = [
            (0x3fea_aaaa_aaaa_aaab_u64, 3, 0x3fe2_84bd_a12f_684c_u64),
            (0x3fe5_5555_5555_5555, 5, 0x3fc0_db20_a88f_4694),
            (0x3fc5_5555_5555_5555, 4, 0x3f49_48b0_fcd6_e9df),
            (0x3fe3_851e_b851_eb85, 5, 0x3fb5_9f25_751c_9c1e),
            (0x3fe0_0000_0000_0000, 7, 0x3f80_0000_0000_0000),
            (0x3fe5_5555_5555_5555, 11, 0x3f87_ad4d_d48a_0b57),
            (0x3ffb_3333_3333_3333, 9, 0x405d_a59f_c4be_2cec),
        ];
        for (base, exponent, bits) in cases {
            let base = f64::from_bits(base);
            assert_eq!(
                pow(base, exponent).to_bits(),
                bits,
                "pow({base}, {exponent})"
            );
        }
    }

    #[test]
    fn power_gives_the_bits_of_the_browser_between_whole_exponents() {
        let cases = [
            (
                0x3fea_aaaa_aaaa_aaab_u64,
                0x3fb7_0a3d_70a3_d70a_u64,
                0x3fef_7aac_c0c7_ad25_u64,
            ),
            (
                0x3fe5_5555_5555_5555,
                0x3ff1_70a3_d70a_3d71,
                0x3fe4_91a1_b08e_796e,
            ),
            (
                0x3fea_aaaa_aaaa_aaab,
                0x4000_b851_eb85_1eb8,
                0x3fe5_dc4d_4cfc_7122,
            ),
            (
                0x3fd5_5555_5555_5555,
                0x3ff8_0000_0000_0000,
                0x3fc8_a234_5cc0_4425,
            ),
            (
                0x3fe0_0000_0000_0000,
                0x3fe0_0000_0000_0000,
                0x3fe6_a09e_667f_3bcd,
            ),
            (
                0x3fea_aaaa_aaaa_aaab,
                0x4008_0000_0000_0000,
                0x3fe2_84bd_a12f_684c,
            ),
        ];
        for (base, exponent, bits) in cases {
            let (base, exponent) = (f64::from_bits(base), f64::from_bits(exponent));
            assert_eq!(
                power(base, exponent).to_bits(),
                bits,
                "power({base}, {exponent})"
            );
        }
    }

    #[test]
    fn hypot_gives_the_bits_of_the_browser() {
        let cases = [
            (3.0, 4.0, 0x4014_0000_0000_0000_u64),
            (10.0, 7.0, 0x4028_69c1_a85c_c346),
            (-5.0, 9.0, 0x4024_975c_d576_8088),
            (20.0, 13.0, 0x4037_da8d_73ab_a1c4),
            (1.0, 1.0, 0x3ff6_a09e_667f_3bcd),
        ];
        for (x, y, bits) in cases {
            assert_eq!(hypot(x, y).to_bits(), bits, "hypot({x}, {y})");
        }
    }
}
