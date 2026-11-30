/**
 * The one-line dog profile under the photo in the calendar's hover card
 * (Andy, 30/11/2026: "On hover, show the dog profile including profile
 * picture"): weight, age and sex, each left out when the salon does not
 * know it. 10,372 of 12,552 dogs have no weight, so most lines are short.
 */
export function petHoverFacts(
  pet: { weightKg?: string | number | null; dateOfBirth?: Date | string | null; gender?: string | null },
  now: Date = new Date(),
): string[] {
  const facts: string[] = [];
  const kg = Number(pet.weightKg);
  if (pet.weightKg !== null && pet.weightKg !== undefined && Number.isFinite(kg) && kg > 0) {
    facts.push(`${Number(kg.toFixed(1))} kg`);
  }
  const dob = pet.dateOfBirth ? new Date(pet.dateOfBirth) : null;
  if (dob && Number.isFinite(dob.getTime()) && dob.getTime() <= now.getTime()) {
    let months = (now.getUTCFullYear() - dob.getUTCFullYear()) * 12 + (now.getUTCMonth() - dob.getUTCMonth());
    if (now.getUTCDate() < dob.getUTCDate()) months -= 1;
    if (months >= 24) facts.push(`${Math.floor(months / 12)} yrs`);
    else if (months >= 12) facts.push("1 yr");
    else if (months >= 1) facts.push(`${months} mo`);
    else facts.push("under 1 mo");
  }
  if (pet.gender === "male") facts.push("Male");
  if (pet.gender === "female") facts.push("Female");
  return facts;
}
