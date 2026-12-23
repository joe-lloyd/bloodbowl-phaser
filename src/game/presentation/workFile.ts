import Phaser from "phaser";

type Work = () => Promise<void>;

function workFileClass() {
  return class WorkFile extends Phaser.Loader.File {
    private readonly work: Work;

    constructor(loader: Phaser.Loader.LoaderPlugin, key: string, work: Work) {
      super(loader, { type: "work", key, url: `work:${key}` });
      this.work = work;
    }

    override load(): void {
      this.state = Phaser.Loader.FILE_LOADING;
      this.work()
        .then(() => {
          this.loader.nextFile(this, true);
        })
        .catch((error: unknown) => {
          console.warn(`Could not load ${this.key}`, error);
          this.loader.nextFile(this, false);
        });
    }

    override onProcess(): void {
      this.state = Phaser.Loader.FILE_PROCESSING;
      this.onProcessComplete();
    }
  };
}

const made: { current: ReturnType<typeof workFileClass> | null } = { current: null };

export function loadWork(loader: Phaser.Loader.LoaderPlugin, key: string, work: Work): void {
  made.current ??= workFileClass();
  loader.addFile(new made.current(loader, key, work));
}
