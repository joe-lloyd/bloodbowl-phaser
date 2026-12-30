use alloc::{format, string::String, vec, vec::Vec};

use super::{Atlas, Depth, Flaw, Job, Layer};

const DISC: &str = "\
    28b52ffd605605e50e006411b20000007b226672616d6573223a7b2269646c652f732f30223a5b342c36\
    2c32342c32302c305d7d2c22706978656c73223a343830616c65747465636f6c6f727322233130323033\
    30222c2223343035303666373038303930613062306330225d2c226b697431313232746f6e65302e356d\
    6174636850313233347d0002040103050502010503050101040003010000000501030401026c8baac934\
    5372913f5e7d9cbbda456483a2c12cc63150ff3d5c7bb8d7ff8cab00aac9ffbcdb9cbb38570000adcc49\
    68009fbeff7998b0cf8aa9c12c9bbad23daccb2f4ebd28405fce3900708fc02b000081a0d13c000000b1\
    d0c32e002d4cb5d4005d7c9b88a7c600accb36557493b2d13c5b7a9900476685a4c32e4d6c0078a8111e\
    6225262949863d0370ccd44e0782c99572026404d0144940bbb2ffbf01e4b4be17a9299f57cabebae7da\
    482e956ca7d08a96be44aff5d609d3135255321ef2172161b39ba97a6e9794e46c2f1061b2804fc332e4\
    1de4f1d2f5e1281337959c382aa559d66d93247b7ec9d16168006ab8af30140380956b65009483f826be\
    8ca5e59861f0515cfc55e0dac09510cf3a2e02477b55a88f1ecfc50a914ad13aab33bb025ad830688940\
    8e7eefd540b4291a0e7d9f2f6168ef057576a91c15887c15";
const BODY: &str = "\
    28b52ffd20577d0200d244111980b71a03dc2d1e4e711c23824cdcf9dbff3cc811865f1629535ffecb5f\
    32f14cc41391d055f51945dac6d46115d63c0032874192b4e8b4a39860ad4bdb14216018acfb4f020051\
    a655e09c";
const CAP: &str = "\
    28b52ffd20442102002e0000007b226672616d6573223a7b2269646c652f732f30223a5b332c332c332c\
    322c305d7d2c22706978656c73223a367d05050505050503030303030305000005000a";
const SHADE: &str = "\
    28b52ffd20570d020084032f0000007b226672616d6573223a7b2269646c652f732f30223a5b342c332c\
    305d7d2c22706978656c73223a31327d00000303000003000002008318b5ba3c";
const PALETTE: &str = r##"{"colors":["#000000","#101010","#202020","#303030","#404040","#505050"],"keep":[],
    "darker":[1,1,1,2,3,4],"rampDark":[0,0,1,2,2,3],"outline":0,"void":0,"kit":{"kit1":[5],"kit2":[]}}"##;

fn packed(hex: &str) -> Vec<u8> {
    let digits: Vec<u8> = hex
        .chars()
        .filter_map(|digit| u8::try_from(digit.to_digit(16)?).ok())
        .collect();
    let pairs = digits.as_chunks().0.iter();
    pairs.map(|[high, low]| high * 16 + low).collect()
}

fn opened(files: &[&str]) -> Vec<Layer> {
    let files = files.iter();
    let layers = files.map(|hex| Layer::open(&packed(hex), Depth::Read));
    layers.map(Result::unwrap).collect()
}

fn page(atlas: &mut Atlas) -> Vec<u8> {
    let stride = atlas.width * 4;
    let mut pixels = vec![0; stride * atlas.heights[0]];
    atlas.paint(0, |row, strip| {
        pixels[row * stride..][..strip.len()].copy_from_slice(strip);
    });
    pixels
}

fn row(pixels: &[u8], width: usize, at: usize) -> String {
    let row = pixels.chunks_exact(width * 4).nth(at).unwrap();
    let shown: Vec<String> = row
        .as_chunks()
        .0
        .iter()
        .take(16)
        .map(|pixel| format!("{:08x}", u32::from_be_bytes(*pixel)))
        .collect();
    shown.join(" ").replace("00000000", ".")
}

fn checksum(bytes: &[u8]) -> u32 {
    bytes.iter().fold(0x811c_9dc5, |sum, byte| {
        (sum ^ u32::from(*byte)).wrapping_mul(0x0100_0193)
    })
}

#[test]
fn smooth_art_is_painted_in_team_colours_at_every_size() {
    let layers = opened(&[DISC]);
    assert_eq!(layers[0].match_pixels(), Some(1234));
    let looks = [
        r#"{"size":32,"eighths":4,"primary":9109504,"secondary":65280}"#,
        r#"{"size":32,"eighths":8,"primary":9109504,"secondary":65280}"#,
        r#"{"size":32,"edges":"straight","names":["idle/s/0","nothing"],"primary":9109504,"secondary":65280}"#,
    ];
    let [half, full, straight] = looks.map(|look| {
        let job = Job::read(look).unwrap();
        let mut atlas = job.atlas(&layers).unwrap();
        let place = atlas.pieces[0].numbers();
        let size = (atlas.width, atlas.heights.clone());
        (place, size, page(&mut atlas))
    });
    assert_eq!((half.0, half.1), ([0, 0, 0, 16, 16, 0, 0], (24, vec![16])));
    assert_eq!(
        row(&half.2, 24, 4),
        ". . . 031b042e 1e341bb3 434956d3 664453ff 72505fff 5f735fff 3b4f3bff 3e323ecf 3f313a99 1b1e202b . . ."
    );
    assert_eq!(checksum(&half.2), 0xb666_e945);
    assert_eq!((full.0, full.1), ([0, 0, 0, 26, 22, 3, 5], (32, vec![22])));
    assert_eq!(checksum(&full.2), 0xaaa6_5646);
    assert_eq!((straight.0, straight.1), ([0, 0, 0, 26, 22, 3, 5], (32, vec![22])));
    assert_eq!(checksum(&straight.2), 0x0568_c377);
}

#[test]
fn classic_layers_lie_over_each_other_with_shades_and_an_outline() {
    let layers = opened(&[BODY, CAP, SHADE]);
    let look = format!(
        r#"{{"layers":2,"names":["idle/s/0","idle/e/0"],"primary":9109504,"secondary":0,"palette":{PALETTE}}}"#
    );
    let job = Job::read(&look).unwrap();
    let mut atlas = job.atlas(&layers).unwrap();
    let places: Vec<_> = atlas.pieces.iter().map(|piece| (piece.name, piece.numbers())).collect();
    assert_eq!(
        places,
        [("idle/s/0", [0, 0, 0, 7, 6, 2, 2]), ("idle/e/0", [0, 8, 0, 1, 1, 0, 0])]
    );
    let pixels = page(&mut atlas);
    let shown: Vec<String> = (0..6).map(|at| row(&pixels, 4096, at)).collect();
    assert_eq!(
        shown.join("\n").replace(" .", ""),
        "\
. 202020ff 202020ff 202020ff
000000ff 404040ff 404040ff 404040ff 202020ff
000000ff 404040ff 404040ff 303030ff 202020ff 101010ff
. 000000ff 303030ff 303030ff 202020ff 303030ff 202020ff
. 000000ff 202020ff 303030ff 560816ff 303030ff
. 000000ff 000000ff 000000ff"
    );
}

#[test]
fn a_file_that_was_cut_short_is_refused() {
    let whole = packed(DISC);
    let cut = Layer::open(&whole[..whole.len() - 40], Depth::Left);
    assert_eq!(cut.err(), Some(Flaw("The layer cannot be unpacked")));
}
