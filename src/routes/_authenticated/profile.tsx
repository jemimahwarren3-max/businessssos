import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { hasPermission, useWorkspace } from "@/hooks/use-workspace";
import { readableError } from "@/lib/format";
import { TALENT_CATEGORIES } from "@/lib/talent-categories";
import {
  AVAILABILITY,
  AVAILABILITY_LABEL,
  PORTFOLIO_KINDS,
  SOCIAL_KEYS,
  WORK_MODES,
  WORK_MODE_LABEL,
  profileCompleteness,
  slugifyTalentName,
  type TalentProfile,
} from "@/lib/talent/talent.contract";
import {
  deleteAchievementFn,
  deletePortfolioItemFn,
  getMyTalentProfileFn,
  saveAchievementFn,
  savePortfolioItemFn,
  saveTalentProfileFn,
  uploadTalentImageFn,
} from "@/lib/talent/talent.functions";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Your talent profile | Kwetuu" }] }),
  component: ProfileBuilder,
});

const SOCIAL_LABEL: Record<(typeof SOCIAL_KEYS)[number], string> = {
  website: "Website",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  x: "X",
};

const PORTFOLIO_KIND_LABEL: Record<(typeof PORTFOLIO_KINDS)[number], string> = {
  image: "Photo",
  video: "Video link",
  document: "Document link",
  project: "Project link",
};

const SELECT_CLASS = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm";

type Draft = {
  slug: string;
  displayName: string;
  headline: string;
  bio: string;
  city: string;
  country: string;
  serviceArea: string;
  workMode: (typeof WORK_MODES)[number];
  yearsExperience: string;
  languages: string;
  availability: (typeof AVAILABILITY)[number];
  socialLinks: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
  avatarUrl: string;
  coverUrl: string;
  categorySlugs: string[];
  skills: string[];
  adultConfirmed: boolean;
  isPublished: boolean;
};

function draftFrom(profile: TalentProfile | null, fallbackName: string): Draft {
  return {
    slug: profile?.slug ?? slugifyTalentName(fallbackName),
    displayName: profile?.display_name ?? fallbackName,
    headline: profile?.headline ?? "",
    bio: profile?.bio ?? "",
    city: profile?.city ?? "",
    country: profile?.country ?? "Zimbabwe",
    serviceArea: profile?.service_area ?? "",
    workMode: profile?.work_mode ?? "both",
    yearsExperience:
      profile?.years_experience === null || !profile ? "" : String(profile.years_experience),
    languages: (profile?.languages ?? []).join(", "),
    availability: profile?.availability ?? "available",
    socialLinks: (profile?.social_links ?? {}) as Draft["socialLinks"],
    avatarUrl: profile?.avatar_url ?? "",
    coverUrl: profile?.cover_url ?? "",
    categorySlugs: (profile?.categories ?? []).map((category) => category.slug),
    skills: profile?.skills ?? [],
    adultConfirmed: profile?.adult_confirmed ?? false,
    isPublished: profile?.is_published ?? false,
  };
}

function ProfileBuilder() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const businessId = workspace.data?.business.id;
  const businessName = workspace.data?.business.name ?? "";
  const canEdit = hasPermission(workspace.data, "business.settings");
  const loadProfile = useServerFn(getMyTalentProfileFn);
  const saveProfile = useServerFn(saveTalentProfileFn);
  const uploadImage = useServerFn(uploadTalentImageFn);

  const profileQuery = useQuery({
    queryKey: ["talent-profile", businessId],
    enabled: Boolean(businessId),
    queryFn: () => loadProfile({ data: { businessId: businessId! } }),
  });
  const profile = profileQuery.data ?? null;

  const [draft, setDraft] = useState<Draft>(() => draftFrom(null, businessName));
  const [skillInput, setSkillInput] = useState("");
  const [openCategory, setOpenCategory] = useState("");

  useEffect(() => {
    if (profileQuery.isSuccess) setDraft(draftFrom(profileQuery.data ?? null, businessName));
  }, [profileQuery.isSuccess, profileQuery.data, businessName]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const completeness = profileCompleteness(profile);

  const saveMutation = useMutation({
    mutationFn: (publish: boolean) =>
      saveProfile({
        data: {
          businessId: businessId!,
          slug: draft.slug,
          displayName: draft.displayName,
          headline: draft.headline,
          bio: draft.bio,
          city: draft.city,
          country: draft.country,
          serviceArea: draft.serviceArea,
          workMode: draft.workMode,
          yearsExperience: draft.yearsExperience === "" ? null : Number(draft.yearsExperience),
          languages: draft.languages
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
          availability: draft.availability,
          socialLinks: draft.socialLinks,
          avatarUrl: draft.avatarUrl,
          coverUrl: draft.coverUrl,
          categorySlugs: draft.categorySlugs,
          skills: draft.skills,
          adultConfirmed: draft.adultConfirmed,
          isPublished: publish,
        },
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["talent-profile", businessId], saved);
      toast.success(saved?.is_published ? "Your profile is live." : "Profile saved.");
    },
    onError: (error: Error) => toast.error(readableError(error, "Could not save your profile.")),
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ kind, file }: { kind: "avatar" | "cover"; file: File }) => {
      const form = new FormData();
      form.set("businessId", businessId!);
      form.set("kind", kind);
      form.set("file", file);
      return { kind, ...(await uploadImage({ data: form })) };
    },
    onSuccess: ({ kind, imageUrl }) => {
      set(kind === "avatar" ? "avatarUrl" : "coverUrl", imageUrl);
      toast.success("Photo added. Save your profile to keep it.");
    },
    onError: (error: Error) => toast.error(readableError(error, "Could not upload that photo.")),
  });

  const addSkill = () => {
    const value = skillInput.trim();
    if (value.length < 2) return;
    if (draft.skills.some((skill) => skill.toLowerCase() === value.toLowerCase())) {
      setSkillInput("");
      return;
    }
    if (draft.skills.length >= 20) {
      toast.error("Add up to 20 skills.");
      return;
    }
    set("skills", [...draft.skills, value.slice(0, 40)]);
    setSkillInput("");
  };

  const toggleCategory = (slug: string) => {
    if (draft.categorySlugs.includes(slug)) {
      set(
        "categorySlugs",
        draft.categorySlugs.filter((value) => value !== slug),
      );
      return;
    }
    if (draft.categorySlugs.length >= 5) {
      toast.error("Choose up to 5 categories.");
      return;
    }
    set("categorySlugs", [...draft.categorySlugs, slug]);
  };

  const categoryName = useMemo(() => {
    const names = new Map<string, string>();
    for (const main of TALENT_CATEGORIES) {
      names.set(main.slug, main.name);
      for (const child of main.subcategories) names.set(child.slug, child.name);
    }
    return names;
  }, []);

  return (
    <AppShell
      businessName={businessName}
      role={workspace.data?.role ?? ""}
      plan={workspace.data?.plan ?? ""}
      isReadOnly={workspace.data?.isReadOnly ?? false}
      billingEnabled={workspace.data?.billingEnabled ?? false}
      title="Talent profile"
      subtitle="How customers find you, see your work and decide to book you."
      subtitleAsTooltip
    >
      {!canEdit ? (
        <p className="text-sm text-muted-foreground">Your role cannot change the profile.</p>
      ) : profileQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading your profile.</p>
      ) : profileQuery.isError ? (
        <p className="text-sm text-destructive">
          {readableError(profileQuery.error, "Could not load your profile.")}
        </p>
      ) : (
        <div className="max-w-3xl space-y-8">
          <section className="rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {profile?.is_published ? "Your profile is live" : "Your profile is not live yet"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {completeness.done} of {completeness.total} done
                  {completeness.missing.length > 0
                    ? `. Still to add: ${completeness.missing.join(", ")}.`
                    : ". Customers can judge your work without asking."}
                </p>
              </div>
              {profile?.is_published ? (
                <Button asChild variant="outline" size="sm">
                  <Link to="/talent/$slug" params={{ slug: profile.slug }}>
                    View public profile
                  </Link>
                </Button>
              ) : null}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-sm font-semibold">About you</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name people know you by">
                <Input
                  value={draft.displayName}
                  maxLength={80}
                  onChange={(event) => set("displayName", event.target.value)}
                />
              </Field>
              <Field
                label="Profile link"
                hint={`kwetuu link: /talent/${draft.slug || "your-name"}`}
              >
                <Input
                  value={draft.slug}
                  maxLength={60}
                  onChange={(event) =>
                    set("slug", event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))
                  }
                />
              </Field>
            </div>
            <Field label="Headline" hint="One line, for example: Wedding photographer in Gweru">
              <Input
                value={draft.headline}
                maxLength={120}
                onChange={(event) => set("headline", event.target.value)}
              />
            </Field>
            <Field label="Bio" hint="What you do, who you do it for and how you work.">
              <Textarea
                value={draft.bio}
                maxLength={2000}
                rows={5}
                onChange={(event) => set("bio", event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="City">
                <Input
                  value={draft.city}
                  maxLength={80}
                  onChange={(event) => set("city", event.target.value)}
                />
              </Field>
              <Field label="Country">
                <Input
                  value={draft.country}
                  maxLength={60}
                  onChange={(event) => set("country", event.target.value)}
                />
              </Field>
              <Field label="Years of experience">
                <Input
                  type="number"
                  min={0}
                  max={80}
                  value={draft.yearsExperience}
                  onChange={(event) => set("yearsExperience", event.target.value)}
                />
              </Field>
            </div>
            <Field label="Areas you cover" hint="For example: Gweru, Kwekwe and Harare">
              <Input
                value={draft.serviceArea}
                maxLength={160}
                onChange={(event) => set("serviceArea", event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="How you work">
                <select
                  className={SELECT_CLASS}
                  value={draft.workMode}
                  onChange={(event) => set("workMode", event.target.value as Draft["workMode"])}
                >
                  {WORK_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {WORK_MODE_LABEL[mode]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Availability">
                <select
                  className={SELECT_CLASS}
                  value={draft.availability}
                  onChange={(event) =>
                    set("availability", event.target.value as Draft["availability"])
                  }
                >
                  {AVAILABILITY.map((value) => (
                    <option key={value} value={value}>
                      {AVAILABILITY_LABEL[value]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Languages" hint="Separate with commas">
                <Input
                  value={draft.languages}
                  onChange={(event) => set("languages", event.target.value)}
                />
              </Field>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-sm font-semibold">Photos</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ImagePicker
                label="Profile photo"
                url={draft.avatarUrl}
                busy={uploadMutation.isPending}
                onPick={(file) => uploadMutation.mutate({ kind: "avatar", file })}
                onClear={() => set("avatarUrl", "")}
              />
              <ImagePicker
                label="Cover photo"
                url={draft.coverUrl}
                busy={uploadMutation.isPending}
                onPick={(file) => uploadMutation.mutate({ kind: "cover", file })}
                onClear={() => set("coverUrl", "")}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Categories</h2>
            <p className="text-xs text-muted-foreground">
              Choose up to 5. The first one you pick is your main category.
            </p>
            {draft.categorySlugs.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {draft.categorySlugs.map((slug, index) => (
                  <li key={slug}>
                    <button
                      type="button"
                      onClick={() => toggleCategory(slug)}
                      className="rounded-full border border-primary bg-accent px-3 py-1 text-xs"
                      aria-label={`Remove ${categoryName.get(slug) ?? slug}`}
                    >
                      {index === 0 ? "Main: " : ""}
                      {categoryName.get(slug) ?? slug} ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="space-y-2">
              {TALENT_CATEGORIES.map((main) => (
                <div key={main.slug} className="rounded-lg border border-border">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm"
                    aria-expanded={openCategory === main.slug}
                    onClick={() => setOpenCategory(openCategory === main.slug ? "" : main.slug)}
                  >
                    <span>{main.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {openCategory === main.slug ? "Hide" : "Show"}
                    </span>
                  </button>
                  {openCategory === main.slug ? (
                    <div className="flex flex-wrap gap-2 border-t border-border px-3 py-3">
                      {[
                        { slug: main.slug, name: `All of ${main.name}` },
                        ...main.subcategories,
                      ].map((option) => (
                        <label
                          key={option.slug}
                          className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={draft.categorySlugs.includes(option.slug)}
                            onChange={() => toggleCategory(option.slug)}
                          />
                          {option.name}
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Skills</h2>
            <div className="flex gap-2">
              <Input
                value={skillInput}
                maxLength={40}
                placeholder="For example: Lightroom"
                onChange={(event) => setSkillInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSkill();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addSkill}>
                Add
              </Button>
            </div>
            {draft.skills.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {draft.skills.map((skill) => (
                  <li key={skill}>
                    <button
                      type="button"
                      className="rounded-full border border-border px-3 py-1 text-xs"
                      aria-label={`Remove ${skill}`}
                      onClick={() =>
                        set(
                          "skills",
                          draft.skills.filter((value) => value !== skill),
                        )
                      }
                    >
                      {skill} ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Links</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {SOCIAL_KEYS.map((key) => (
                <Field key={key} label={SOCIAL_LABEL[key]}>
                  <Input
                    value={draft.socialLinks[key] ?? ""}
                    placeholder="https://"
                    maxLength={600}
                    onChange={(event) =>
                      set("socialLinks", { ...draft.socialLinks, [key]: event.target.value })
                    }
                  />
                </Field>
              ))}
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-border p-4">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={draft.adultConfirmed}
                disabled={profile?.adult_confirmed ?? false}
                onChange={(event) => set("adultConfirmed", event.target.checked)}
              />
              <span>I am 18 or older. Kwetuu profiles are for adults only.</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Switch
                  checked={draft.isPublished}
                  onCheckedChange={(value) => set("isPublished", value)}
                  aria-label="Show my profile publicly"
                />
                <span className="text-sm">Show my profile publicly</span>
              </div>
              <Button
                onClick={() => saveMutation.mutate(draft.isPublished)}
                disabled={saveMutation.isPending || !businessId}
              >
                {saveMutation.isPending ? "Saving" : "Save profile"}
              </Button>
            </div>
          </section>

          {profile ? (
            <>
              <PortfolioEditor businessId={businessId!} profile={profile} />
              <AchievementsEditor businessId={businessId!} profile={profile} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Save your profile first, then add your work and achievements.
            </p>
          )}
        </div>
      )}
    </AppShell>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <Label>{label}</Label>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function ImagePicker({
  label,
  url,
  busy,
  onPick,
  onClear,
}: {
  label: string;
  url: string;
  busy: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {url ? (
        <img
          src={url}
          alt={label}
          className="h-32 w-full rounded-lg border border-border object-cover"
        />
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
          No photo yet
        </div>
      )}
      <div className="flex gap-2">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          aria-label={`Upload ${label.toLowerCase()}`}
          className="text-xs"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onPick(file);
            event.target.value = "";
          }}
        />
        {url ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function PortfolioEditor({ businessId, profile }: { businessId: string; profile: TalentProfile }) {
  const queryClient = useQueryClient();
  const saveItem = useServerFn(savePortfolioItemFn);
  const deleteItem = useServerFn(deletePortfolioItemFn);
  const uploadImage = useServerFn(uploadTalentImageFn);
  const [kind, setKind] = useState<(typeof PORTFOLIO_KINDS)[number]>("image");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const onSaved = (saved: TalentProfile | null) =>
    queryClient.setQueryData(["talent-profile", businessId], saved);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("businessId", businessId);
      form.set("kind", "portfolio");
      form.set("file", file);
      return uploadImage({ data: form });
    },
    onSuccess: ({ imageUrl }) => setMediaUrl(imageUrl),
    onError: (error: Error) => toast.error(readableError(error, "Could not upload that photo.")),
  });

  const add = useMutation({
    mutationFn: () =>
      saveItem({
        data: {
          businessId,
          kind,
          title,
          description,
          mediaUrl: kind === "image" ? mediaUrl : "",
          linkUrl: kind === "image" ? "" : linkUrl,
          sortOrder: profile.portfolio.length,
        },
      }),
    onSuccess: (saved) => {
      onSaved(saved);
      setTitle("");
      setDescription("");
      setMediaUrl("");
      setLinkUrl("");
      toast.success("Added to your work.");
    },
    onError: (error: Error) => toast.error(readableError(error, "Could not add that work.")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteItem({ data: { businessId, id } }),
    onSuccess: onSaved,
    onError: (error: Error) => toast.error(readableError(error, "Could not remove that work.")),
  });

  return (
    <section className="space-y-4">
      <h2 className="text-sm font-semibold">Your work</h2>
      {profile.portfolio.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {profile.portfolio.map((item) => (
            <li key={item.id} className="space-y-2 rounded-lg border border-border p-3">
              {item.media_url ? (
                <img
                  src={item.media_url}
                  alt={item.title}
                  className="h-36 w-full rounded-md object-cover"
                  loading="lazy"
                />
              ) : null}
              <p className="text-sm font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">{PORTFOLIO_KIND_LABEL[item.kind]}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(item.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Nothing here yet. Add at least 3 pieces so customers can judge your work.
        </p>
      )}
      <div className="space-y-3 rounded-lg border border-border p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <select
              className={SELECT_CLASS}
              value={kind}
              onChange={(event) => setKind(event.target.value as typeof kind)}
            >
              {PORTFOLIO_KINDS.map((value) => (
                <option key={value} value={value}>
                  {PORTFOLIO_KIND_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title">
            <Input
              value={title}
              maxLength={100}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Description">
          <Textarea
            value={description}
            maxLength={600}
            rows={2}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        {kind === "image" ? (
          <ImagePicker
            label="Photo"
            url={mediaUrl}
            busy={upload.isPending}
            onPick={(file) => upload.mutate(file)}
            onClear={() => setMediaUrl("")}
          />
        ) : (
          <Field label="Link" hint="For example a YouTube video or a Google Drive document">
            <Input
              value={linkUrl}
              placeholder="https://"
              maxLength={600}
              onChange={(event) => setLinkUrl(event.target.value)}
            />
          </Field>
        )}
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending || upload.isPending}
        >
          Add work
        </Button>
      </div>
    </section>
  );
}

function AchievementsEditor({
  businessId,
  profile,
}: {
  businessId: string;
  profile: TalentProfile;
}) {
  const queryClient = useQueryClient();
  const saveItem = useServerFn(saveAchievementFn);
  const deleteItem = useServerFn(deleteAchievementFn);
  const [title, setTitle] = useState("");
  const [issuer, setIssuer] = useState("");
  const [year, setYear] = useState("");

  const onSaved = (saved: TalentProfile | null) =>
    queryClient.setQueryData(["talent-profile", businessId], saved);

  const add = useMutation({
    mutationFn: () =>
      saveItem({
        data: {
          businessId,
          title,
          issuer,
          year: year === "" ? null : Number(year),
          description: "",
        },
      }),
    onSuccess: (saved) => {
      onSaved(saved);
      setTitle("");
      setIssuer("");
      setYear("");
      toast.success("Achievement added.");
    },
    onError: (error: Error) => toast.error(readableError(error, "Could not add that achievement.")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteItem({ data: { businessId, id } }),
    onSuccess: onSaved,
    onError: (error: Error) => toast.error(readableError(error, "Could not remove it.")),
  });

  return (
    <section className="space-y-4">
      <h2 className="text-sm font-semibold">Awards and qualifications</h2>
      {profile.achievements.length > 0 ? (
        <ul className="space-y-2">
          {profile.achievements.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
            >
              <span className="text-sm">
                {item.title}
                {item.issuer ? `, ${item.issuer}` : ""}
                {item.year ? ` (${item.year})` : ""}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(item.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
        <Field label="Title">
          <Input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Given by">
          <Input
            value={issuer}
            maxLength={120}
            onChange={(event) => setIssuer(event.target.value)}
          />
        </Field>
        <Field label="Year">
          <Input
            type="number"
            min={1950}
            max={2100}
            value={year}
            onChange={(event) => setYear(event.target.value)}
          />
        </Field>
        <Button type="button" onClick={() => add.mutate()} disabled={add.isPending}>
          Add
        </Button>
      </div>
    </section>
  );
}
