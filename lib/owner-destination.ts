export function ownerDestination(value:unknown) {
  return typeof value==="string" && /^(?:\/|\/home-preview(?:\?customize=1)?|\/calendar|\/camera|\/weather|\/rooms|\/threads(?:\?chat=(?:erika|bella|mia|group))?|\/photos|\/calls|\/settings|\/history|\/contacts(?:\?(?:person=(?:erika|bella|mia)|group=1))?|\/admin(?:\/[a-z-]+)?)$/.test(value)
    ? value : "/";
}
