import { computed, signal } from '@angular/core';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { catchError, debounceTime, expand, map, reduce, switchMap, tap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Paginated } from './models';

export type ListQuery = Record<string, string | number>;

const PAGE_SIZE = 25;

/**
 * Liste paginée par le serveur : page, recherche et filtres.
 * À créer dans un initialiseur de champ (contexte d'injection).
 */
export class ListStore<T> {
  readonly items = signal<T[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly search = signal('');
  readonly filters = signal<ListQuery>({});
  readonly loading = signal(true);
  readonly failed = signal(false);

  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  readonly from = computed(() => (this.total() ? (this.page() - 1) * PAGE_SIZE + 1 : 0));
  readonly to = computed(() => Math.min(this.page() * PAGE_SIZE, this.total()));
  readonly filtered = computed(
    () => !!this.search().trim() || Object.values(this.filters()).some((v) => v !== '')
  );

  private readonly requests = new Subject<void>();
  private readonly typing = new Subject<void>();

  constructor(private readonly fetch: (query: ListQuery) => Observable<Paginated<T>>) {
    this.requests
      .pipe(
        tap(() => this.loading.set(true)),
        // switchMap : une réponse lente ne remplace jamais une plus récente.
        switchMap(() =>
          this.fetch({ ...this.query(), page: this.page(), page_size: PAGE_SIZE }).pipe(
            map((res) => ({ res, status: 200 })),
            catchError((err) => of({ res: null, status: err?.status as number }))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(({ res, status }) => {
        if (!res && status === 404 && this.page() > 1) {
          this.setPage(1);
          return;
        }
        this.loading.set(false);
        this.failed.set(!res);
        if (res) {
          this.items.set(res.results);
          this.total.set(res.count);
        }
      });
    this.typing
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => this.setPage(1));
  }

  reload(): void {
    this.requests.next();
  }

  setPage(page: number): void {
    this.page.set(Math.max(1, page));
    this.reload();
  }

  setSearch(text: string): void {
    this.search.set(text);
    this.typing.next();
  }

  setFilter(key: string, value: string): void {
    this.filters.update((f) => ({ ...f, [key]: value }));
    this.setPage(1);
  }

  clear(): void {
    this.search.set('');
    this.filters.set({});
    this.setPage(1);
  }

  /** Toutes les lignes correspondant à la recherche et aux filtres, pour l'export. */
  all(): Observable<T[]> {
    const get = (page: number) => this.fetch({ ...this.query(), page, page_size: 500 });
    let page = 1;
    return get(page).pipe(
      expand((res) => (res.next ? get(++page) : EMPTY)),
      reduce((rows, res) => [...rows, ...res.results], [] as T[])
    );
  }

  private query(): ListQuery {
    const query: ListQuery = {};
    if (this.search().trim()) query['search'] = this.search().trim();
    for (const [key, value] of Object.entries(this.filters())) {
      if (value !== '') query[key] = value;
    }
    return query;
  }
}
