import React, { useEffect, useMemo } from "react";
import { Title } from "../componentWarehouse/HudTitle";
import { useNavigate } from "react-router-dom";
import { EventBus } from "../../../services/EventBus";
import { SoundSuite } from "../../sound/SoundSuite";
import { CATALOG_ENTRIES } from "../../sound/catalog";
import { BINDING_LABELS } from "../../sound/bindingLabels";
import { SoundToggle } from "../hud/SoundToggle";
import { appSound } from "../../sound/SoundManager";
import {
  HudButton,
  PageHeader,
  PageShell,
  Section,
} from "../componentWarehouse/HudKit";

interface SoundTestProps {
  eventBus: EventBus;
}

export const SoundTest: React.FC<SoundTestProps> = ({ eventBus }) => {
  const suite = useMemo(() => new SoundSuite(eventBus, appSound), [eventBus]);
  const navigate = useNavigate();

  useEffect(() => {
    appSound.setScene("silent");
    return () => {
      appSound.stop();
      appSound.setScene("menu");
    };
  }, []);

  const handleBack = () => {
    navigate("/");
  };

  return (
    <PageShell width="medium">
      <PageHeader
        title="Audio Debug Dashboard"
        back={{ label: "← Back to Main Menu", onClick: handleBack }}
      />

      <Section title="Sound Settings" bodyClassName="flex flex-col gap-4">
        <SoundToggle />
        <div className="flex flex-wrap gap-2">
          {(["menu", "drive", "pressure"] as const).map((scene) => (
            <HudButton
              key={scene}
              onClick={() => {
                appSound.setScene(scene);
              }}
            >
              {{ menu: "Menu", drive: "Drive", pressure: "Final turns" }[scene]}
            </HudButton>
          ))}
          <HudButton
            variant="danger"
            onClick={() => {
              appSound.stop();
            }}
          >
            Stop All
          </HudButton>
        </div>
      </Section>

      <Section
        title={`Interaction Sound Catalog (${String(CATALOG_ENTRIES.length)})`}
      >
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {CATALOG_ENTRIES.map((sound) => (
            <div
              key={sound.name}
              className="flex items-center justify-between gap-4 rounded-hud border border-white/10 bg-black/30 px-3 py-2"
            >
              <div className="min-w-0">
                <Title level="row" as="p">
                  {sound.label}
                </Title>
                <div className="text-hud-sm text-hud-dim">
                  {BINDING_LABELS[sound.name].join(", ")}
                </div>
              </div>
              <HudButton
                size="sm"
                className="shrink-0"
                onClick={() => {
                  suite.play(sound.name);
                }}
              >
                Play
              </HudButton>
            </div>
          ))}
        </div>
      </Section>
    </PageShell>
  );
};
