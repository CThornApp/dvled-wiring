# Verified spec sheet — connectION v1.3.1 (catalog 2026.12.02-3)

Verified 2026-12-02 against official Absen and NovaStar PDFs. Every link below returned HTTP 200 that day.
Provenance tags: **DATASHEET** / **MANUAL** = official document · **CALC** = arithmetic on official values · **ESTIMATED** = conservative estimate where the manufacturer publishes nothing (confirm with Absen) · **NEC** = code calculation.

## Absen cabinets (standard main panel per pitch)
Panel W = datasheet W/m² × panel area (CALC). Area: 0.2025 m² (600×337.5) or 0.5184 m² (960×540).

| Model | Pitch mm | Panel W×H×D mm | Pixels | Weight | Brightness / refresh | W/m² max/avg | W/panel max/avg | Sheet | Cabinets per 110 V main cable |
|---|---|---|---|---|---|---|---|---|---|
| KLCOB0.7 V2 | 0.78 | 600×337.5×39.3 | 768×432 | 4.6 kg / 10.12 lb | 800 nit / 3840 Hz | 450/150 | 91.1/30.4 W | V20250813 | **8** (MANUAL) |
| KLCOB0.9 V2 | 0.93 | 600×337.5×39.3 | 640×360 | 4.4 kg / 9.68 lb | 800 nit / 3840 Hz | 395/132 | 80.0/26.7 W | V20260204 | **9** (MANUAL) |
| KLCOB1.2 V2 | 1.25 | 600×337.5×39.3 | 480×270 | 4.4 kg / 9.68 lb | 800 nit / 3840 Hz | 350/117 | 70.9/23.7 W | V20260204 | **10** (MANUAL) |
| KLCOB1.5 V2 | 1.56 | 600×337.5×39.3 | 384×216 | 4.4 kg / 9.68 lb | 800 nit / 3840 Hz | 326/109 | 66.0/22.1 W | V20260204 | **11** (MANUAL) |
| KLCOB0.9 Pro V2 | 0.93 | 600×337.5×39.3 | 640×360 | 4.4 kg / 9.68 lb | 1000 nit / 7680 Hz | 450/150 | 91.1/30.4 W | V20260410 | **7** (ESTIMATED) |
| KLCOB1.2 Pro V2 | 1.25 | 600×337.5×39.3 | 480×270 | 4.4 kg / 9.68 lb | 1000 nit / 7680 Hz | 400/134 | 81.0/27.1 W | V20260410 | **8** (ESTIMATED) |
| KLCOB1.5 Pro V2 | 1.56 | 600×337.5×39.3 | 384×216 | 4.3 kg / 9.46 lb | 1000 nit / 7680 Hz | 400/134 | 81.0/27.1 W | V20260410 | **8** (ESTIMATED) |
| KLCOB1.8 Pro V2 | 1.87 | 600×337.5×39.3 | 320×180 | 4.3 kg / 9.46 lb | 1000 nit / 7680 Hz | 396/132 | 80.2/26.7 W | V20260410 | **8** (ESTIMATED) |
| NX1.5 | 1.5 | 960×540×43.5 | 640×360 | 10.5 kg / 23.1 lb | 800 nit / 7680 Hz | 480/160 | 248.8/82.9 W | 2026-04-13 | **3** (MANUAL) |
| NX1.8 | 1.875 | 960×540×43.5 | 512×288 | 10.5 kg / 23.1 lb | 800 nit / 7680 Hz | 450/150 | 233.3/77.8 W | 2026-04-13 | **3** (ESTIMATED) |
| NX2.5 | 2.5 | 960×540×43.5 | 384×216 | 10.4 kg / 22.88 lb | 800 nit / 7680 Hz | 420/140 | 217.7/72.6 W | 2026-04-13 | **3** (ESTIMATED) |
| CL0.9 V3 | 0.9375 | 600×337.5×29.8 | 640×360 | 4.4 kg / 9.7 lb (CALC) | 1200 nit / 7680 Hz | 427/143 | 86.5/29.0 W | V20260203 | **8** (ESTIMATED) |
| CL1.2 V3 | 1.25 | 600×337.5×29.8 | 480×270 | 4.4 kg / 9.7 lb (CALC) | 1200 nit / 7680 Hz | 399/133 | 80.8/26.9 W | V20260203 | **8** (ESTIMATED) |

All values except the cable cap and the per-panel watts are DATASHEET. All models run on 100–240 VAC.

### Cascade rules
- **KLCOB V2 power (MANUAL, User Manual 2025 §4.1).** One 3×1.5 mm² / 14 AWG main cable carries 8 / 9 / 10 / 11 panels at 110 V for KLCOB0.7 / 0.9 / 1.2 / 1.5 V2 (16 / 18 / 20 / 22 at 220 V). Main cable feeds the **bottom** cabinet. The 2023 manual (3×2.5 mm², 14 per cable) is superseded.
- **KLCOB Pro V2 power (ESTIMATED).** No Pro V2 manual is public. The 2025 manual table does not list Pro V2 models.
- **KLCOB V2 distribution formula (MANUAL §4.1).** Design power = active power ÷ PF 0.9 × 1.15. Applied to circuit loading by default.
- **KLCOB V2 data (MANUAL §4.2).** RJ45 CAT5, either port in or out, "S"-type up-down, ≤ 655,360 px per port.
- **NX power (MANUAL §4.2).** 3×1.5 mm² main cable to the bottom cabinet, in series. Only NX1.5 is published: 3 per cable at 110 V (7 at 220 V). The 2022 NX manual (NX1.5/1.8/2.5/3.7) and a later NX1.2–NX3.7 edition (seen only on a third-party mirror) carry the same single figure. NX1.8 and NX2.5 are ESTIMATED.
- **NX data (MANUAL §4.3).** RJ45 CAT5, ≤ 655,360 px per port.
- **CL V3.** No public user/installation manual as of 2026-12-02. KLCOB V2 practice assumed; power cap ESTIMATED.
- **ESTIMATED run cap.** floor(708.75 W ÷ panel max W). Lowest wattage per 110 V main cable implied by Absen's published figures (current datasheet W/m² × panel area × manual cap): KLCOB1.2 V2 10×70.88 W = 708.8 W; KLCOB0.9 V2 9×79.99 W = 719.9 W; KLCOB1.5 V2 11×66.02 W = 726.2 W; KLCOB0.7 V2 8×91.13 W = 729.0 W; NX1.5 3×248.8 W = 746.5 W.
- **Circuits (NEC).** 120 V × 20 A × 80% = **1,920 W** continuous (toggle 2,400 W). Up to 4 runs per circuit.

### Line-up decisions
- **KLCOB V2 / Pro V2:** all 8 models on the 2026-04-11 Absen US sheet are included (0.7/0.9/1.2/1.5 V2 and 0.9/1.2/1.5/1.8 Pro V2). Small 2-in-1 (300×337.5) and 3-in-1 (450×337.5) panels are noted, not modeled.
- **NX:** the current NA spec sheet (2026-04-13) and cutsheet V2.3 (2026-03-27) list only NX1.5 / NX1.8 / NX2.5. **NX1.2** appeared only on cutsheet V2.1 (2025) and has no published per-panel pixel count, so it is left out. **NX3.7** appears only in the 2022 manual and is not in the NA line-up. Small panels (960×270, 240×540, 240×810, 240×1080) are noted, not modeled.
- **CL V3:** Absen publishes only CL0.9 V3 and CL1.2 V3. CL0.7 Pro V3 was shown at NAB 2026 without a spec sheet; no CL1.5 V3 exists. Not modeled.

### Datasheet discrepancies
- **KLCOB0.7 V2.** Datasheet V20250813: 450/150 W/m², 4.6 kg. 2025 manual: 437/146 W/m², 4.4 kg. The app uses the datasheet.
- **NX1.8.** 2026 sheet 450/150; manual and 2025 cutsheet 420/140. The app uses 450/150.
- **NX2.5.** 2026 sheet 420/140; manual 450/150. The app uses the current 420/140.

## NovaStar controllers (DATASHEET)
| Model | Type | Ethernet ports | Max load | Per port 8-bit | Per port 10-bit (used) | Max width/height | Doc |
|---|---|---|---|---|---|---|---|
| VX400 Pro | all-in-one | 4 | 2,600,000 px | 650,000 | not published | 10,240 / 8,192 | VX400 Pro Specifications V1.4.0 |
| VX600 Pro | all-in-one | 6 | 3,900,000 px | 650,000 | not published | 10,240 / 8,192 | VX600 Pro Specifications V1.4.0 |
| VX1000 Pro | all-in-one | 10 | 6,500,000 px | 650,000 | not published | 10,240 / 8,192 | VX1000 Pro Specifications V1.4.0 |
| VX2000 Pro | all-in-one | 20 | 13,000,000 px | 650,000 | 325,000 | 16,384 / 8,192 | VX2000 Pro Specifications V1.4.0 |
| MX20 | COEX box | 6 | 3,900,000 px | 659,722 | 329,861 | 4,096 / 4,096 | MX20 Specifications V1.5.1 |
| MX30 | COEX box | 10 | 6,500,000 px | 659,722 | 329,861 | 16,384 / 16,384 | MX30 Specifications V1.5.1 |
| MX40 Pro | COEX box | 20 | 9,000,000 px | 659,722 | 329,861 | 16,384 / 16,384 | MX40 Pro Specifications V1.5.1 |
| H2 (H_20xRJ45 cards) | modular, per card | 20 per card (≤2 cards = 40) | 13,000,000 px per card | 650,000 | 325,000 | 10,752 / 10,752 | H2 Video Wall Splicer Specifications V1.17.0 |
| H5 (H_20xRJ45 cards) | modular, per card | 20 per card (≤3 cards = 60) | 13,000,000 px per card | 650,000 | 325,000 | 10,752 / 10,752 | H5 Video Wall Splicer Specifications V1.17.0 |
| MX6000 Pro (4×10G + CVT10) | modular, per card | 40 per card (≤8 cards = 320) | 17,694,720 px per card | 659,722 | 329,861 | 16,384 / 16,384 | MX6000 Pro Specifications V1.5.1 |

The effective per-port cap in the app is min(NovaStar per-port value, Absen 655,360). Modular chassis: H2/H5 are modeled with H_20xRJ45 sending cards; MX6000 Pro with the 1G solution (MX_4×10G fiber output card + 4× CVT10 = 40 RJ45 ports, 17,694,720 px per card).

## Official document URLs
- [KLCOB V2 / KLCOB Pro V2 Series Specifications (Absen US, 2026-04-11: V2 sheets V20250813/V20260204, Pro V2 sheets V20260410)](https://www.usabsen.com/wp-content/uploads/2026/04/KLCOB-V2KLCOB-V2-Pro-Series-Specifications202604111-KLCOB-V2KLCOB-V2-Pro-Series-Specifications202604111.pdf)
- [KLCOB V2 Series User Manual (2025, Absen Europe) — covers KLCOB0.7/0.9/1.2/1.5 V2](https://www.absen-europe.com/wp-content/uploads/2025/10/KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025-KLCOB-V2-Series-User-Manual-2025.pdf)
- [KLCOB V2 Series User Manual (2023, Absen Japan) — SUPERSEDED (3×2.5 mm² cable, 14 panels @110 V); listed for reference only](https://www.absen.jp/wp-content/uploads/2024/11/KLCOB-V2-Series-User-Manual-2023-KLCOB-V2-Series-User-Manual-2023.pdf)
- [KLCOB V2 / KLCOB Pro V2 Series product page (Absen US)](https://www.usabsen.com/product/klcob-v2-series/)
- [NX Series Specifications (Absen US, 2026-04-13; NX1.5/NX1.8/NX2.5)](https://www.usabsen.com/wp-content/uploads/2026/04/NX-Specifications-2026.04.131-NX-Specifications-2026.04.131.pdf)
- [NX Series Cutsheet V2.3 (NA, 2026-03-27; NX1.5/NX1.8/NX2.5)](https://www.usabsen.com/product/nx-series/NX-Series-Cutsheet_V2.3_20260327.pdf)
- [NX Series Cutsheet V2.1 (NA, 2025-02-21; last sheet listing NX1.2) — superseded](https://www.usabsen.com/product/nx-series/NX-Series-Cutsheet_V2.3_20260327.pdf)
- [NX Series Product User Manual (NX1.5/1.8/2.5/3.7, 2022)](https://cdn.assetserver.net/_assets/absen/pdf/b5618300-manual.pdf)
- [NX Series product page (Absen US)](https://www.usabsen.com/product/nx-series/)
- [CL V3 Specifications (Absen US, V20260203; CL0.9 V3 / CL1.2 V3)](https://www.usabsen.com/wp-content/uploads/2026/02/CL-V3-Specifications-CL-V3-Specifications.pdf)
- [CL V3 Series product page (Absen US)](https://www.usabsen.com/product/cl-v3-series/)
- [NovaStar VX400 Pro Specifications V1.4.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/VX400%20Pro%20All-in-One%20Controller%20Specifications-V1.4.0.pdf)
- [NovaStar VX600 Pro Specifications V1.4.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/VX600%20Pro%20All-in-One%20Controller%20Specifications-V1.4.0.pdf)
- [NovaStar VX1000 Pro Specifications V1.4.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/VX1000%20Pro%20All-in-One%20Controller%20Specifications-V1.4.0.pdf)
- [NovaStar VX2000 Pro Specifications V1.4.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/VX2000%20Pro%20All-in-One%20Controller%20Specifications-V1.4.0.pdf)
- [NovaStar VX Pro Series User Manual V1.4.2](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/VX%20Pro%20Series%20All-in-One%20Controller%20User%20Manual-V1.4.2.pdf)
- [NovaStar MX20 Specifications V1.5.1](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/MX20%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf)
- [NovaStar MX30 Specifications V1.5.1](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/MX30%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf)
- [NovaStar MX40 Pro Specifications V1.5.1](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/MX40%20Pro%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf)
- [NovaStar MX6000 Pro Specifications V1.5.1](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/MX6000%20Pro%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf)
- [NovaStar H2 Video Wall Splicer Specifications V1.17.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/H2%20Video%20Wall%20Splicer%20Specifications-V1.17.0.pdf)
- [NovaStar H5 Video Wall Splicer Specifications V1.17.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/H5%20Video%20Wall%20Splicer%20Specifications-V1.17.0.pdf)

## Samsung (catalog 2026.12.02-3)
Samsung cabinets, S-Boxes and I/G cards live in `data/catalog.json` with per-field provenance (`prov`: manual / datasheet / configurator / estimated / calc). Sources: IEA / IER-IFR / IWC manuals, Samsung product pages, SBB-CS4F/CS4B/SNOWAAE manuals, IWJ installation manual (SNOW-1810U), and Samsung Display Configurator quotes 207082/207083/207084 and earlier.

| S-Box | Trunk | Ports | I/G card | I/G SKU | I/G included | DIP switches |
|---|---|---|---|---|---|---|
| SBB-SNOWJMU / SNOWJAU | Copper HDBT | 4 | SNOW-1810U HDBT I/G | BN91-20525A (IWJ install manual) | 4 | none shown in manual |
| SBB-CS4FPGS | Copper HDBT | 4 | CS4F HDBT I/G | supplied, no separate SKU published | 4 | none shown in manual |
| SBB-CS4BPGS | Fiber (QSFP+) | 4 | CS4B optical I/G | supplied, no separate SKU published | 4 | none shown in manual |
| SBB-SNOWAAE (8K) | Fiber | 8 | AAE optical I/G | supplied (2); add-on CY-IGAOFS (2 I/G per pack) | 2 | none shown in manual |

Daisy chain (110 V / 220 V): IEA, IEA-E, IF025R 2/4 (configurator; IEA manual 3/6); IEA-F 10/20; IW008C 4/8; IER/IF015R per manual. Circuits: floor(V × A × 0.8 / max W) cabinets per circuit (matches every configurator PDF).

### OCM data routing (v1.3.1, CONFIGURATOR)
Transcribed from configurator data-flow pages (IF025R 6×6, 5×1, 1×5, IE015A 5×4 plus quote configs). Leapfrog order for 1-wide/1-high sections: n=2 1,2 · 3 1,3,2 · 4 1,2,4,3 · 5 1,3,5,4,2 (position 1 = I/G cabinet). Larger blocks: bottom row → column 1 → column serpentine (last two columns as a row serpentine when an even number of columns remain). Every hop adjacent or one-cabinet leap; return to I/G adjacent, diagonal or one leap.
