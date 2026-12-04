// The caller supplies a dedicated simulation connection and a separate usage recorder.
export async function observeInRollback(db, windows, {maxTicks, reserve, infer, recordUsage, commit}) {
  if (!Number.isSafeInteger(maxTicks) || maxTicks<0) throw Error("Invalid observer budget");
  let spentTicks=0;
  const turns=[];
  await db.exec("begin");
  try {
    for (const window of windows) {
      const ceiling=reserve(window);
      if (!Number.isSafeInteger(ceiling) || ceiling<0) throw Error("Invalid reservation");
      if (ceiling>maxTicks-spentTicks || (maxTicks>0 && spentTicks===maxTicks)) break;
      const result=await infer(window,ceiling);
      if (!Number.isSafeInteger(result.ticks) || result.ticks<0) throw Error("Invalid usage");
      if (result.ticks) await recordUsage(window,result.ticks);
      spentTicks+=result.ticks;
      if (result.ticks>ceiling) throw Error("Inference exceeded its reservation");
      turns.push(await commit(db,window,result.reply));
    }
    return {turns,spentTicks};
  } finally {
    await db.exec("rollback");
  }
}
