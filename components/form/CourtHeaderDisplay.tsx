import { FormSection } from "./FormSection";

export function CourtHeaderDisplay() {
  return (
    <FormSection
      title="PART 02 — Court Identification"
      note="Court name — Fixed for this generator. Every order is captioned for the United States District Court for the Southern District of Florida. There is nothing to edit."
    >
      <div className="rounded-md border bg-white px-4 py-3 text-center font-serif text-sm leading-6">
        <p>UNITED STATES DISTRICT COURT</p>
        <p>SOUTHERN DISTRICT OF FLORIDA</p>
      </div>
    </FormSection>
  );
}
