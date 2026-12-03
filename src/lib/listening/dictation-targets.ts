// Phrases heard in the recording for this edition. For choice questions these
// are the spoken clues, which can differ from the printed answer options.
export const cambridge21Test4Dictation: Readonly<Record<number, readonly [string, string]>> = {
  1: ["p1-sid-9", "Leigh"],
  2: ["p1-sid-16", "motorbike"],
  3: ["p1-sid-18", "hairdresser"],
  4: ["p1-sid-22", "suit"],
  5: ["p1-sid-25", "laptop"],
  6: ["p1-sid-31", "Monday"],
  7: ["p1-sid-41", "coffee"],
  8: ["p1-sid-46", "books"],
  9: ["p1-sid-54", "plants"],
  10: ["p1-sid-58", "cinema"],
  11: ["p2-sid-5", "Breakout area"],
  12: ["p2-sid-6", "Business Connections Zone"],
  13: ["p2-sid-13", "every member of your organisation"],
  14: ["p2-sid-10", "fashion and jewellery outlets, as well as grocery chains"],
  15: ["p2-sid-16", "76 restaurants worldwide"],
  16: ["p2-sid-19", "regular donations"],
  17: ["p2-sid-23", "business practices in different cultures"],
  18: ["p2-sid-26", "helping people gain employment"],
  19: ["p2-sid-28", "flexibility to cope with new directions"],
  20: ["p2-sid-30", "different obstacles in people's own lives"],
  21: ["p3-sid-5", "specific cases"],
  22: ["p3-sid-18", "intergenerational living"],
  23: ["p3-sid-22", "multi-storey apartment blocks"],
  24: ["p3-sid-26", "an urban high-rise"],
  25: ["p3-sid-30", "how new ideas get generated"],
  26: ["p3-sid-31", "people's needs change"],
  27: ["p3-sid-38", "worry about conditions"],
  28: ["p3-sid-42", "better for the planet"],
  29: ["p3-sid-45", "disabled or elderly"],
  30: ["p3-sid-49", "older people to get to know one another"],
  31: ["p4-sid-5", "routine"],
  32: ["p4-sid-9", "trials"],
  33: ["p4-sid-13", "calming"],
  34: ["p4-sid-15", "pillows"],
  35: ["p4-sid-19", "anxiety"],
  36: ["p4-sid-22", "medication"],
  37: ["p4-sid-24", "awake"],
  38: ["p4-sid-26", "distraction"],
  39: ["p4-sid-29", "nature"],
  40: ["p4-sid-31", "volume"],
};

// Clip boundaries checked against the Cambridge 21 Test 4 recordings served by the app.
// Apply them only to the known audio and its original imported timestamps.
const cambridge21Test4ClipCorrections: Readonly<Record<string, readonly [
  originalStart: number, originalEnd: number, start: number, end: number,
]>> = {
  "p1-sid-0": [48.12, 50.60, 100.80, 104.65],
  "p1-sid-1": [54.22, 56.94, 104.80, 108.12],
  "p1-sid-2": [110.67, 111.78, 108.64, 111.78],
  "p1-sid-9": [127.33, 128.28, 125.20, 128.12],
  "p1-sid-10": [128.44, 131.32, 128.18, 131.90],
  "p1-sid-11": [133.76, 136.21, 132.08, 136.03],
  "p1-sid-24": [180.68, 183.40, 179.55, 183.12],
  "p1-sid-36": [278.37, 281.49, 278.25, 282.25],
  "p1-sid-37": [283.97, 287.49, 282.55, 287.28],
  "p1-sid-52": [331.44, 332.08, 330.42, 332.08],
  "p1-sid-61": [354.96, 356.48, 353.98, 356.48],
  "p2-sid-15": [222.81, 227.45, 220.75, 227.10],
  "p3-sid-26": [204.59, 215.17, 204.43, 216.18],
  "p3-sid-43": [306.70, 315.26, 307.17, 315.10],
  "p4-sid-17": [216.77, 223.51, 215.88, 222.98],
  "p4-sid-25": [287.56, 296.58, 286.68, 296.18],
  "p4-sid-26": [297.14, 307.74, 296.07, 307.00],
  "p4-sid-29": [322.27, 332.59, 321.40, 332.59],
};

export function correctCambridge21Test4DictationTiming(
  audioUrl: string,
  cue: { id: string; startTime: number; endTime: number },
): { startTime: number; endTime: number } {
  const { id, startTime, endTime } = cue;
  const part = /^p([1-4])-/.exec(id)?.[1];
  const file = audioUrl.split(/[?#]/, 1)[0].split("/").at(-1) ?? "";
  const asset = /^(?:\d+-)?cambridge-ielts-21-academic-listening-test-4-([1-4])\.mp3$/.exec(file);
  const timing = cambridge21Test4ClipCorrections[id];
  if (!part || asset?.[1] !== part || !timing || timing[0] !== startTime || timing[1] !== endTime) {
    return { startTime, endTime };
  }
  return { startTime: timing[2], endTime: timing[3] };
}
