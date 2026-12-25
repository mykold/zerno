use tauri::image::Image;

const RED: [u8; 4] = [239, 68, 68, 255];
#[cfg(windows)]
const SIZE: u32 = 32;

/// Draws a round dot of `radius` with its centre at `x` and `y`
fn draw(rgba: &mut [u8], width: u32, x: u32, y: u32, radius: u32) {
    for (i, pixel) in rgba.chunks_exact_mut(4).enumerate() {
        let i = i as u32;
        let (dx, dy) = ((i % width).abs_diff(x), (i / width).abs_diff(y));
        if dx * dx + dy * dy <= radius * radius {
            pixel.copy_from_slice(&RED);
        }
    }
}

/// For the corner of the icon in the taskbar
#[cfg(windows)]
pub fn dot() -> Image<'static> {
    let mut rgba = vec![0; (SIZE * SIZE * 4) as usize];
    draw(&mut rgba, SIZE, SIZE / 2, SIZE / 2, SIZE / 3);
    Image::new_owned(rgba, SIZE, SIZE)
}

/// The icon with a dot in its bottom right corner
pub fn with_dot(icon: &Image) -> Image<'static> {
    let (width, height) = (icon.width(), icon.height());
    let mut rgba = icon.rgba().to_vec();
    let radius = width / 5;
    draw(
        &mut rgba,
        width,
        width - radius - 1,
        height - radius - 1,
        radius,
    );
    Image::new_owned(rgba, width, height)
}
