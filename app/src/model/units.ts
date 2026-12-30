// Physical constants and unit conversions (energies in eV, lengths in Å).

// hc in eV·Å as used by the legacy ReMagX program (CODATA: 12398.41984). Kept so results stay
// comparable with legacy output (decisions F-34, D-29: no deviation from legacy physics).
export const HC_EV_ANGSTROM = 12398.326

// Photon wavelength in Å for an energy in eV.
export function wavelengthFromEnergy(energy: number): number {
  return HC_EV_ANGSTROM / energy
}

// Fixed-angle scan geometry in Unit1.cpp. Energy in eV, theta in degrees.
export function qzFromAngle(theta: number, energy: number): number {
  const wavevector = 2 * Math.PI / wavelengthFromEnergy(energy)
  return 2 * wavevector * Math.sin(theta / 180 * Math.PI)
}
