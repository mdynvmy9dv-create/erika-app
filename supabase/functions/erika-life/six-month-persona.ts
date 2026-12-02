// Pure fixture for the authenticated staging simulation. No queue or provider access.
export function sixMonthPersona() {
  const weekly = [
    ["How did opening at the café go? I'll start dinner.", "Busy morning. Pasta sounds good tonight.", "warm"],
    ["I work late Tuesdays. Can we walk after my shift?", "Yeah. I'll meet you by the front door.", "warm"],
    ["Long day. Can we just sit together for a bit?", "Of course. I'll put the kettle on.", "concerned"],
    ["I always train before work on Thursdays. Want to join?", "Yes. Let's leave time for breakfast.", "amused"],
    ["How are you feeling about work this week?", "Can we talk about it on our walk?", "curious"],
    ["I prefer walking to the market. Want company?", "Yes, let's pick out dinner together.", "warm"],
    ["I prefer quiet Sundays.", "Same. Coffee at home sounds good.", "calm"],
  ];
  return Array.from({length:180},(_,index)=>{
    const day=index+1;
    let [message,reply,emotion]=weekly[index%7];
    const photo=day%21===0;
    if(photo) [message,reply]=["Send me a photo from your walk when you get a chance.","I'll pick one when I get home."];
    if(day===1) [message,reply]=["My favorite trail is Wildwood.","Wildwood sounds like a good Saturday together."];
    if(day===60) [message,reply]=["I prefer quiet mornings.","I'll leave us some space before work."];
    if(day===120) [message,reply]=["I dislike quiet mornings.","Got it. Music with breakfast again."];
    if([30,90,180].includes(day)) [message,reply]=["What was my favorite trail again?","Let me think back."];
    return {day,message,reply,emotion,photo};
  });
}
