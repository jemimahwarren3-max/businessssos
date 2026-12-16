import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CategorySelect } from "@/components/talent/project-bits";
import { todayIso } from "@/components/talent/request-helpers";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { readableError } from "@/lib/format";
import {
  OPPORTUNITY_KINDS,
  OPPORTUNITY_KIND_LABEL,
  ORGANISATION_KINDS,
  ORGANISATION_KIND_LABEL,
  type MyOpportunities,
  type MyOrganisation,
} from "@/lib/talent/opportunities.contract";
import { saveMyOrganisationFn, saveOpportunityFn } from "@/lib/talent/opportunities.functions";
import { WORK_MODES, WORK_MODE_LABEL } from "@/lib/talent/talent.contract";

type OrgKind = (typeof ORGANISATION_KINDS)[number];
type OppKind = (typeof OPPORTUNITY_KINDS)[number];
type Mode = (typeof WORK_MODES)[number];
type Opportunity = MyOpportunities[number];

const selectClass = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm";

function suggestSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function OrganisationForm({
  organisation,
  onDone,
  onCancel,
}: {
  organisation: MyOrganisation | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const save = useServerFn(saveMyOrganisationFn);
  const [name, setName] = useState(organisation?.name ?? "");
  const [slug, setSlug] = useState(organisation?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(organisation));
  const [kind, setKind] = useState<OrgKind>(organisation?.kind ?? "company");
  const [about, setAbout] = useState(organisation?.about ?? "");
  const [website, setWebsite] = useState(organisation?.website ?? "");
  const [city, setCity] = useState(organisation?.city ?? "");
  const [country, setCountry] = useState(organisation?.country ?? "Zimbabwe");
  const [contactEmail, setContactEmail] = useState(organisation?.contact_email ?? "");
  const [publish, setPublish] = useState(organisation?.is_published ?? true);
  const [adult, setAdult] = useState(Boolean(organisation));

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          slug,
          name,
          kind,
          about,
          website,
          city,
          country,
          contactEmail,
          publish,
          adultConfirmed: adult as true,
        },
      }),
    onSuccess: (saved) => {
      toast.success(
        saved.verified
          ? "Organisation saved."
          : "Organisation saved. Our team will check it before your opportunities show.",
      );
      onDone();
    },
    onError: (error) =>
      toast.error(readableError(error as Error, "The organisation was not saved.")),
  });
  const nameChanged = organisation !== null && name.trim() !== organisation.name;
  const ready = name.trim().length >= 2 && slug.length >= 3 && adult;

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <h2 className="font-semibold">
        {organisation ? "Edit organisation" : "Set up your organisation"}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="org-name">Organisation name</Label>
          <Input
            id="org-name"
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugTouched) setSlug(suggestSlug(e.target.value));
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-kind">Kind</Label>
          <select
            id="org-kind"
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as OrgKind)}
          >
            {ORGANISATION_KINDS.map((value) => (
              <option key={value} value={value}>
                {ORGANISATION_KIND_LABEL[value]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {nameChanged && organisation?.verified ? (
        <p className="text-sm text-muted-foreground">
          Changing the name means our team checks the organisation again. Your opportunities are
          hidden until then.
        </p>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="org-slug">Page link</Label>
        <Input
          id="org-slug"
          maxLength={60}
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
        />
        <p className="text-xs text-muted-foreground">
          Your page will be at /org/{slug || "your-name"}. Lowercase letters, numbers and dashes.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="org-about">About</Label>
        <Textarea
          id="org-about"
          rows={4}
          maxLength={2000}
          value={about}
          placeholder="What you do and the kind of talent you support."
          onChange={(e) => setAbout(e.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="org-website">Website (helps our check)</Label>
          <Input
            id="org-website"
            maxLength={300}
            value={website}
            placeholder="https://"
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-email">Contact email for our team (not shown publicly)</Label>
          <Input
            id="org-email"
            type="email"
            maxLength={200}
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-city">Town or city</Label>
          <Input
            id="org-city"
            maxLength={80}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-country">Country</Label>
          <Input
            id="org-country"
            maxLength={60}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={publish} onCheckedChange={(value) => setPublish(value === true)} />
        <span>Show my organisation page publicly</span>
      </label>
      {!organisation ? (
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={adult} onCheckedChange={(value) => setAdult(value === true)} />
          <span>I am 18 or older and allowed to act for this organisation.</span>
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!ready || mutation.isPending} onClick={() => mutation.mutate()}>
          {organisation ? "Save changes" : "Save organisation"}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function OpportunityForm({
  opportunity,
  onDone,
}: {
  opportunity: Opportunity | null;
  onDone: () => void;
}) {
  const save = useServerFn(saveOpportunityFn);
  const [kind, setKind] = useState<OppKind>(opportunity?.kind ?? "sponsorship");
  const [title, setTitle] = useState(opportunity?.title ?? "");
  const [description, setDescription] = useState(opportunity?.description ?? "");
  const [eligibility, setEligibility] = useState(opportunity?.eligibility ?? "");
  const [offer, setOffer] = useState(opportunity?.offer ?? "");
  const [categorySlug, setCategorySlug] = useState(opportunity?.category_slug ?? "");
  const [city, setCity] = useState(opportunity?.city ?? "");
  const [workMode, setWorkMode] = useState<Mode>(opportunity?.work_mode ?? "both");
  const [applyBy, setApplyBy] = useState(opportunity?.apply_by ?? "");
  const [free, setFree] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          opportunityId: opportunity?.id ?? null,
          kind,
          title,
          description,
          eligibility,
          offer,
          categorySlug,
          city,
          workMode,
          applyBy: applyBy || null,
          freeToApply: free as true,
        },
      }),
    onSuccess: () => {
      toast.success(opportunity ? "Opportunity updated." : "Opportunity posted.");
      onDone();
    },
    onError: (error) =>
      toast.error(readableError(error as Error, "The opportunity was not saved.")),
  });
  const ready = title.trim().length >= 5 && description.trim().length >= 30 && free;

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <h2 className="font-semibold">{opportunity ? "Edit opportunity" : "Post an opportunity"}</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <div className="space-y-1.5">
          <Label htmlFor="opp-title">Title</Label>
          <Input
            id="opp-title"
            maxLength={120}
            value={title}
            placeholder="For example sponsorship for a Gweru dance crew"
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="opp-kind">Kind</Label>
          <select
            id="opp-kind"
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as OppKind)}
          >
            {OPPORTUNITY_KINDS.map((value) => (
              <option key={value} value={value}>
                {OPPORTUNITY_KIND_LABEL[value]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="opp-description">Description</Label>
        <Textarea
          id="opp-description"
          rows={6}
          maxLength={4000}
          value={description}
          placeholder="What it is, what you expect from the talent, and how you will choose."
          onChange={(e) => setDescription(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">At least 30 characters.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="opp-eligibility">Who can apply (optional)</Label>
        <Textarea
          id="opp-eligibility"
          rows={3}
          maxLength={1500}
          value={eligibility}
          placeholder="For example based in the Midlands, with a portfolio of at least five pieces."
          onChange={(e) => setEligibility(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="opp-offer">What you offer (optional)</Label>
        <Input
          id="opp-offer"
          maxLength={300}
          value={offer}
          placeholder="For example 300 USD and studio time, paid by us"
          onChange={(e) => setOffer(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Shown as your own words. You pay it directly; it never goes through Kwetuu.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="opp-category">Category</Label>
          <CategorySelect
            id="opp-category"
            value={categorySlug}
            emptyLabel="Any category"
            onChange={setCategorySlug}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="opp-mode">Where</Label>
          <select
            id="opp-mode"
            className={selectClass}
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as Mode)}
          >
            {WORK_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {WORK_MODE_LABEL[mode]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="opp-city">Town or city (optional)</Label>
          <Input
            id="opp-city"
            maxLength={80}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="opp-apply">Applications close (optional)</Label>
          <Input
            id="opp-apply"
            type="date"
            min={todayIso()}
            value={applyBy}
            onChange={(e) => setApplyBy(e.target.value)}
          />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={free} onCheckedChange={(value) => setFree(value === true)} />
        <span>
          Applying is free. I will not ask talent for any fee, deposit or payment to apply or to
          receive what is offered.
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!ready || mutation.isPending} onClick={() => mutation.mutate()}>
          {opportunity ? "Save changes" : "Post opportunity"}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
