/*
 * Drives the sticky `top` on the nav sidebar (and the open mobile drawer) so a menu taller than
 * the viewport travels with the page in both directions, pinning to the bottom on the way down
 * and the top on the way up. A menu that fits stays pinned at the top.
 */
(() => {
    // A second copy of the script would track its own state but never see a scroll event, and
    // its stale `top` would fight this one's.
    if (window.__sidebarCoscrollBound) {
        return;
    }

    window.__sidebarCoscrollBound = true;

    const MOBILE_CLASS = 'sidebar-coscroll-mobile';

    // Same query as Filament's `lg` breakpoint and the stylesheet. A rem query follows the
    // browser's default font size, so a fixed pixel width would disagree with the CSS whenever
    // that isn't 16px.
    const desktopQuery = window.matchMedia('(min-width: 64rem)');

    const getTopbarOffset = () => document.querySelector('.fi-topbar-ctn')?.offsetHeight ?? 0;
    const isDesktop = () => desktopQuery.matches;
    const isMobileDrawerEnabled = () => window.filamentData?.sidebarCoscroll?.mobileDrawer !== false;

    let sidebar = null;
    let bounds = null;
    let currentTop = null;
    let lastScrollY = window.scrollY;
    let closeTimer = null;
    let isMobileCoScrolling = false;
    let observer = null;

    // Drops the records of the script's own attribute writes, so the observer only reacts to
    // changes made by someone else and scrolling never schedules a measure.
    const ignoreOwnMutations = () => observer?.takeRecords();

    const setTop = (top, force = false) => {
        if (top === currentTop && ! force) {
            return;
        }

        currentTop = top;
        sidebar.style.setProperty('top', `${top}px`, 'important');
        ignoreOwnMutations();
    };

    const clampTop = (top) => Math.min(bounds.max, Math.max(bounds.min, top));

    /**
     * Layout is only read here, never in the scroll handler, so scrolling does not force a
     * reflow after each `top` write. `lastScrollY` is left to the scroll handler: resetting it here
     * would drop a scroll that has happened but whose event is still pending.
     */
    const measure = () => {
        if (! sidebar) {
            return;
        }

        // The stylesheet only makes the sidebar sticky where it should co-scroll. Elsewhere, such
        // as a closed drawer, top navigation or a closed fully collapsible sidebar, Filament keeps
        // it `fixed` and the script leaves it alone.
        if (getComputedStyle(sidebar).position !== 'sticky') {
            bounds = null;
            currentTop = null;
            sidebar.style.removeProperty('top');
            sidebar.style.removeProperty('margin-top');
            ignoreOwnMutations();

            return;
        }

        const desktop = isDesktop();
        const offset = getTopbarOffset();

        if (desktop) {
            sidebar.style.removeProperty('margin-top');
        } else {
            sidebar.style.setProperty('margin-top', `-${offset}px`);
        }

        const max = desktop ? offset : 0;

        bounds = {
            min: Math.min(max, window.innerHeight - sidebar.offsetHeight),
            max,
        };

        // Always written: a Livewire morph of the sidebar component strips the inline style, and
        // the value it had may be the one already cached.
        setTop(clampTop(currentTop ?? (desktop ? sidebar.getBoundingClientRect().top : 0)), true);
    };

    const onScroll = () => {
        const delta = window.scrollY - lastScrollY;

        lastScrollY = window.scrollY;

        if (bounds) {
            setTop(clampTop(currentTop - delta));
        }
    };

    /**
     * The mobile class outlives `fi-sidebar-open` until the slide-out finishes, otherwise the
     * drawer snaps back to `fixed` mid-transition. The state lives in `isMobileCoScrolling`
     * rather than the class, because a Livewire morph of the sidebar component strips the class:
     * it is then put back without losing the drawer's position. Returns whether it measured.
     */
    const syncMobileState = () => {
        if (! sidebar) {
            return false;
        }

        const shouldCoScroll = isMobileDrawerEnabled() && ! isDesktop() && sidebar.classList.contains('fi-sidebar-open');

        if (shouldCoScroll) {
            clearTimeout(closeTimer);
            closeTimer = null;

            if (isMobileCoScrolling && sidebar.classList.contains(MOBILE_CLASS)) {
                return false;
            }

            if (! isMobileCoScrolling) {
                isMobileCoScrolling = true;
                currentTop = null;
            }

            sidebar.classList.add(MOBILE_CLASS);
            measure();

            return true;
        }

        if (isMobileCoScrolling && ! closeTimer) {
            closeTimer = setTimeout(() => {
                closeTimer = null;
                isMobileCoScrolling = false;
                sidebar?.classList.remove(MOBILE_CLASS);
                measure();
            }, isDesktop() ? 0 : 350);
        }

        return false;
    };

    let resizeObserver = null;
    let frame = null;

    // Debounced so the read happens after layout settles, not mid-resize.
    const scheduleMeasure = () => {
        if (frame) {
            cancelAnimationFrame(frame);
        }

        frame = requestAnimationFrame(() => {
            frame = null;

            if (! syncMobileState()) {
                measure();
            }
        });
    };

    const init = () => {
        sidebar = document.querySelector('.fi-sidebar');
        bounds = null;
        currentTop = null;
        clearTimeout(closeTimer);
        closeTimer = null;
        isMobileCoScrolling = false;

        resizeObserver?.disconnect();
        observer?.disconnect();
        observer = null;

        if (! sidebar) {
            return;
        }

        resizeObserver = new ResizeObserver(scheduleMeasure);
        resizeObserver.observe(sidebar);

        // Toggling `fi-sidebar-open` on desktop can switch the sidebar between `fixed` and sticky.
        // `style` is watched because a Livewire morph of the sidebar component (`refresh-sidebar`)
        // removes the inline `top` and `margin-top`; the script's own writes are ignored.
        observer = new MutationObserver(() => {
            if (! syncMobileState()) {
                scheduleMeasure();
            }
        });
        observer.observe(sidebar, { attributes: true, attributeFilter: ['class', 'style'] });

        if (! syncMobileState()) {
            measure();
        }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleMeasure);
    document.addEventListener('livewire:navigated', init);

    init();
})();
