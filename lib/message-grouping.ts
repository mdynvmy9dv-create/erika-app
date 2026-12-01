const maximumGroupGap = 5 * 60 * 1000;

// Group only contiguous messages from the same sender on the same local day.
export function isSameMessageGroup(earlier?:string, later?:string) {
  if (!earlier || !later) return false;
  const first=new Date(earlier);
  const second=new Date(later);
  const gap=second.getTime()-first.getTime();
  return Number.isFinite(gap) && gap>=0 && gap<=maximumGroupGap &&
    first.toDateString()===second.toDateString();
}
