import { describe, expect, it } from "vitest";
import { discoverContactLinks, enrichCreatorContact } from "@/lib/creators/enrich";

const MX = async () => [{ exchange: "mx.example-mail.com", priority: 10 }];

describe("login wall and platform boilerplate filtering", () => {
  it("does not treat Instagram or Meta boilerplate as the creator's website", () => {
    const links = discoverContactLinks(
      `<a href="https://about.meta.com">About</a>
       <a href="https://help.instagram.com/123">Help</a>
       <a href="https://instagram.com/accounts/password/reset?next=x">Reset</a>
       <a href="https://sarahbuilds.co">Site</a>`,
      "https://www.instagram.com/sarahbuilds/",
    );

    expect(links.website).toEqual(["https://sarahbuilds.co"]);
    expect(links.socials).toEqual([]);
    expect(links.linkInBio).toEqual([]);
  });

  it("keeps about.me and other real personal sites", () => {
    const links = discoverContactLinks(
      `<a href="https://about.me/sarah">About me</a>`,
      "https://linktr.ee/sarah",
    );
    expect(links.website).toEqual(["https://about.me/sarah"]);
  });

  it("stops at a login wall instead of reading footer contacts", async () => {
    const fetchImpl = (async () =>
      new Response(
        `<html><head><title>Log in • Instagram</title></head><body>
          <a href="mailto:privacy@instagram.com">Privacy</a>
        </body></html>`,
        { status: 200, headers: { "content-type": "text/html" } },
      )) as unknown as typeof fetch;

    const result = await enrichCreatorContact({
      profileUrl: "https://www.instagram.com/sarahbuilds/",
      fetchImpl,
      mxResolver: MX,
      now: () => 0,
    });

    expect(result.email).toBeNull();
    expect(result.website).toBeNull();
    expect(result.secondaryLinks).toEqual([]);
    expect(result.contactStatus).toBe("dm_only");
    expect(result.notes[0]).toContain("login wall");
  });

  it("leaves a login wall DM only with no invented website", async () => {
    const fetchImpl = (async () =>
      new Response(
        `<html><head><title>Login • Instagram</title></head><body>
          <a href="https://about.meta.com">Meta</a>
          <a href="https://instagram.com/accounts/password/reset?next=/x">Forgot?</a>
        </body></html>`,
        { status: 200, headers: { "content-type": "text/html" } },
      )) as unknown as typeof fetch;

    const result = await enrichCreatorContact({
      profileUrl: "https://www.instagram.com/sarahbuilds/",
      fetchImpl,
      mxResolver: MX,
      now: () => 0,
    });

    expect(result.email).toBeNull();
    expect(result.website).toBeNull();
    expect(result.secondaryLinks).toEqual([]);
    expect(result.contactStatus).toBe("dm_only");
  });
});
