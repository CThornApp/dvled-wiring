# Verified spec sheet — IVS dvLED Wiring Planner v1 (catalog 2026.12.02-1)

Verified 2026-12-02 against official Absen and NovaStar PDFs. Every link below returned HTTP 200 that day.
Provenance tags: **DATASHEET** / **MANUAL** = official document · **CALC** = arithmetic on official values · **DERIVED** = conservative estimate where Absen publishes nothing (confirm with Absen) · **NEC** = code calculation.

## Absen cabinets
Panel W per panel = W/m² × panel area (CALC). Panel area is 0.2025 m² for 600×337.5 and 0.5184 m² for 960×540. BTU/h per panel = datasheet BTU/m² × area (CALC).

| Model | Pitch mm | Panel W×H×D | Pixels | Weight | W/m² max/avg (DATASHEET) | W/panel max/avg (CALC) | BTU/h/panel max/avg | LED | Maintenance | Cabinets per 110 V main cable |
|---|---|---|---|---|---|---|---|---|---|---|
| KLCOB0.9 V2 | 0.93 | 600×337.5×39.3 mm (23.62×13.29×1.55 in) | 640×360 | 4.4 kg / 9.68 lb | 395/132 | 80.0/26.7 W | 273/91 | Flip-Chip COB | Front (modules & PSU) | **9** (MANUAL) |
| KLCOB1.2 V2 | 1.25 | 600×337.5×39.3 mm (23.62×13.29×1.55 in) | 480×270 | 4.4 kg / 9.68 lb | 350/117 | 70.9/23.7 W | 242/81 | Flip-Chip COB | Front (modules & PSU) | **10** (MANUAL) |
| NX1.8 | 1.875 | 960×540×43.5 mm (37.80×21.26×1.71 in) | 512×288 | 10.5 kg / 23.1 lb | 450/150 | 233.3/77.8 W | 796/265 | Black SMD 3-in-1 1515 | Front or Rear (modules, PSU, receiving card) | **3** (DERIVED) |
| NX2.5 | 2.5 | 960×540×43.5 mm (37.80×21.26×1.71 in) | 384×216 | 10.4 kg / 22.88 lb | 420/140 | 217.7/72.6 W | 743/248 | Black SMD 3-in-1 2121 | Front or Rear (modules, PSU, receiving card) | **3** (DERIVED) |
| CL0.9 V3 | 0.9375 | 600×337.5×29.8 mm (23.62×13.29×1.17 in) | 640×360 | 4.4 kg / 9.7 lb | 427/143 | 86.5/29.0 W | 295/99 | Flip-Chip COB | Front (modules & PSU) | **8** (DERIVED) |
| CL1.2 V3 | 1.25 | 600×337.5×29.8 mm (23.62×13.29×1.17 in) | 480×270 | 4.4 kg / 9.7 lb | 399/133 | 80.8/26.9 W | 276/92 | Flip-Chip COB | Front (modules & PSU) | **8** (DERIVED) |

The CL V3 datasheet gives weight in kg only, so the lb value is converted. All models run on 100–240 VAC (DATASHEET).

### Cascade rules
- **KLCOB V2, power (MANUAL, User Manual 2025 §4.1).** One 3×1.5 mm² / 14 AWG main cable carries 8 / 9 / 10 / 11 panels at 110 V for KLCOB0.7 / 0.9 / 1.2 / 1.5 V2, and 16 / 18 / 20 / 22 at 220 V. Panels are chained with the panel-connecting power cables, and the main cable feeds the **bottom** cabinet. Up/down jumpers come pre-installed. Left/right jumps use the supplied network cable and the T-type power cord.
- **KLCOB V2 distribution formula (MANUAL §4.1).** Design power = active power ÷ PF (0.9) × 1.15. The app applies this to circuit loading by default, and you can toggle it off.
- **KLCOB V2, data (MANUAL §4.2).** RJ45 CAT5, either port in or out, "S"-type up-down routing, ≤ 655,360 px per network port.
- **NX, power (MANUAL, NX User Manual §4.2).** Uses 3×1.5 mm² main cable to the bottom cabinet, chained in series. The **only** 110 V figure published is NX1.5 at 3 cabinets per cable (7 at 220 V). Nothing is published for NX1.8 or NX2.5, so the cap is **DERIVED**.
- **NX, data (MANUAL §4.3).** RJ45 CAT5, ≤ 655,360 px per port. The manual's 3×3 NX1.8 example uses 3 cabinets per cable, one column each.
- **CL V3.** I found no public user or installation manual as of 2026-12-02. The app assumes KLCOB V2 practice because the form factor is the same, and the power cap is **DERIVED**.
- **DERIVED run cap.** floor(708.75 W ÷ cabinet max W). The 708.75 W figure is the lowest per-cable wattage implied by Absen's own published 110 V figures: KLCOB1.2 V2 10 × 70.88 W = 708.8 W, KLCOB0.9 V2 9 × 79.99 W = 719.9 W, NX1.5 3 × 248.8 W = 746.5 W.
- **Circuits (NEC).** 120 V × 20 A × 80% = **1,920 W** continuous per circuit. You can toggle this to 2,400 W. Up to 4 runs share a circuit (duplex = 2, quad = 3–4).

### Datasheet discrepancies
- **NX1.8.** The current US sheet (V20260330) lists 450/150 W/m². The V20250224 sheet lists 375/125, and the NX manual and 2025 cutsheet list 420/140. The app uses **450/150**, which is the newest and the highest.
- **NX2.5.** The current US sheet (V20260330) lists 420/140 W/m². Sheets from 2022 and 2023 and the NX manual list 450/150. The app uses **420/140**, the current sheet. Absen's 1.15 design factor and ±15% tolerance cover the gap.

## NovaStar controllers (DATASHEET)
| Model | Ethernet ports | Max load | Per port 8-bit | Per port 10-bit | Max width/height | Doc |
|---|---|---|---|---|---|---|
| VX400 Pro | 4 | 2.6 M px | 650,000 | not published | 10,240 / 8,192 | V1.2.0 |
| VX1000 Pro | 10 | 6.5 M px | 650,000 | not published | 10,240 / 8,192 | V1.2.0 |
| VX2000 Pro | 20 | 13 M px | 650,000 | 480,000 | 16,384 / 8,192 | V1.2.0 |
| MX40 Pro | 20 | 9 M px | 659,722 | 494,791 (A10s Pro / A8s Pro only) | 16,384 | V1.5.0 |

The effective per-port cap in the app is min(NovaStar per-port value, Absen 655,360).

## Official document URLs
- [KLCOB V2 / KLCOB V2 Pro Series Specifications (Absen US, 2026-04-11)](https://www.usabsen.com/wp-content/uploads/2026/04/KLCOB-V2KLCOB-V2-Pro-Series-Specifications202604111-KLCOB-V2KLCOB-V2-Pro-Series-Specifications202604111.pdf)
- [KLCOB V2 Series User Manual (2025, Absen Europe)](https://www.absen-europe.com/wp-content/uploads/2025/10/KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025.pdf)
- [KLCOB V2 Series product page (Absen US)](https://www.usabsen.com/product/klcob-v2-series/)
- [NX Series Specifications (Absen US, V20260330)](https://www.usabsen.com/wp-content/uploads/2026/04/NX-Specifications-2026.04.131-NX-Specifications-2026.04.131.pdf)
- [NX Series Cutsheet V2.1 (NA)](https://usabsen.com/nx-series/NX-Series-Cutsheet_V2.1.pdf)
- [NX Series Product User Manual (NX1.5/1.8/2.5/3.7)](https://cdn.assetserver.net/_assets/absen/pdf/b5618300-manual.pdf)
- [CL V3 Specifications (Absen US, V20260203)](https://www.usabsen.com/wp-content/uploads/2026/02/CL-V3-Specifications-CL-V3-Specifications.pdf)
- [CL V3 Series product page (Absen)](https://www.absen.com/product/cl-v3-series/)
- [NovaStar VX400 Pro Specifications V1.2.0](https://oss.novastar.tech/uploads/2025/10/VX400-Pro-All-in-One-Controller-Specifications-V1.2.0.pdf)
- [NovaStar VX1000 Pro Specifications V1.2.0](https://oss.novastar.tech/uploads/2025/10/VX1000-Pro-All-in-One-Controller-Specifications-V1.2.0.pdf)
- [NovaStar VX2000 Pro Specifications V1.2.0](https://oss.novastar.tech/uploads/2025/10/VX2000-Pro-All-in-One-Controller-Specifications-V1.2.0.pdf)
- [NovaStar MX40 Pro Specifications V1.5.0](https://oss.novastar.tech/uploads/2025/10/MX40-Pro-LED-Display-Controller-Specifications-V1.5.0.pdf)
