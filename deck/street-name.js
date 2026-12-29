// the survey gives a word like these to a road without a name. no map and no sign shows it.
export const unnamed = /^(local (road|street)|access road|main road|airport access|ramp|interchange|unnamed road)$/i;
export const isFreeway = (name) =>
  /^(Trans-Canada Highway|Highway \d|Bow Valley Trail|Stoney Trail|Deerfoot Trail|Crowchild Trail|Queen Elizabeth Way|Gardiner Expressway|Don Valley Parkway|Red Hill Valley Parkway|Lincoln M\. Alexander Parkway|Conestoga Parkway)/.test(name);
