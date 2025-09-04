/**
 * Inside this file you will use the classes and functions from rx.js
 * to add visuals to the svg element in index.html, animate them, and make them interactive.
 *
 * Study and complete the tasks in observable exercises first to get ideas.
 *
 * Course Notes showing Asteroids in FRP: https://tgdwyer.github.io/asteroids/
 *
 * You will be marked on your functional programming style
 * as well as the functionality that you implement.
 *
 * Document your code!
 */

import "./style.css";

import {
    Observable,
    catchError,
    filter,
    fromEvent,
    interval,
    map,
    scan,
    switchMap,
    take,
    merge,
} from "rxjs";
import { fromFetch } from "rxjs/fetch";

/** Constants */

const Viewport = {
    CANVAS_WIDTH: 600,
    CANVAS_HEIGHT: 400,
} as const;

const Birb = {
    WIDTH: 42,
    HEIGHT: 30,
} as const;

const Constants = {
    PIPE_WIDTH: 50,
    TICK_RATE_MS: 10, // Might need to change this!  //TC:Change to 10 millseconds to make the game fluently.
    GRAVITY: 0.1, //TC:The acceleration due to gravity causes the birb to fall at an accelerated pace.
    JUMP_VEL: -2 //TC:Increase the upward speed when jumping
} as const;

// User input

type Key = "Space";

// State processing

type BirbState = Readonly<{
    pos:number,  //TC: The position of the birb.
    vel:number,  //TC: The velocity of the birb.
}>;

type State = Readonly<{
    gameEnd: boolean;
    birb: BirbState; //TC: The state of the birb is added into the game.
}>;

const initialState: State = {
    gameEnd: false,
    birb: {
        pos: Viewport.CANVAS_HEIGHT / 2,  //TC:The bird is at the center of the canvas.
        vel: 0, //TC: At the beginning, the velocity is 0.
    }
};

/**
 * Updates the state by proceeding with one time step.
 *
 * @param s Current state
 * @returns Updated state
 */
const tick = (s: State):State => {
    const newVel = s.birb.vel + Constants.GRAVITY; //TC:Because of gravity, the downward speed of the birb will keep increasing.
    const newPos = s.birb.pos + newVel; //TC:The position of the birb will change due to the velocity.
    return{
        ...s, //TC:Copy all attributes.
        //TC:Update the status of the birb.
        birb:{
            pos:newPos,
            vel:newVel,
        },
    };
};

// Rendering (side effects)

/**
 * Brings an SVG element to the foreground.
 * @param elem SVG element to bring to the foreground
 */
const bringToForeground = (elem: SVGElement): void => {
    elem.parentNode?.appendChild(elem);
};

/**
 * Displays a SVG element on the canvas. Brings to foreground.
 * @param elem SVG element to display
 */
const show = (elem: SVGElement): void => {
    elem.setAttribute("visibility", "visible");
    bringToForeground(elem);
};

/**
 * Hides a SVG element on the canvas.
 * @param elem SVG element to hide
 */
const hide = (elem: SVGElement): void => {
    elem.setAttribute("visibility", "hidden");
};

/**
 * Creates an SVG element with the given properties.
 *
 * See https://developer.mozilla.org/en-US/docs/Web/SVG/Element for valid
 * element names and properties.
 *
 * @param namespace Namespace of the SVG element
 * @param name SVGElement name
 * @param props Properties to set on the SVG element
 * @returns SVG element
 */
const createSvgElement = (
    namespace: string | null,
    name: string,
    props: Record<string, string> = {},
): SVGElement => {
    const elem = document.createElementNS(namespace, name) as SVGElement;
    Object.entries(props).forEach(([k, v]) => elem.setAttribute(k, v));
    return elem;
};

const render = (): ((s: State) => void) => {
    // Canvas elements
    const gameOver = document.querySelector("#gameOver") as SVGElement;
    const container = document.querySelector("#main") as HTMLElement;

    // Text fields
    const livesText = document.querySelector("#livesText") as HTMLElement;
    const scoreText = document.querySelector("#scoreText") as HTMLElement;

    const svg = document.querySelector("#svgCanvas") as SVGSVGElement;

    svg.setAttribute(
        "viewBox",
        `0 0 ${Viewport.CANVAS_WIDTH} ${Viewport.CANVAS_HEIGHT}`,
    );
    /**
     * Renders the current state to the canvas.
     *
     * In MVC terms, this updates the View using the Model.
     *
     * @param s Current state
     */
    
    let birdImg:SVGElement;

    return (s: State) => {
        // Add birb to the main grid canvas
        if(!birdImg){   //TC:Create it only when the birb does not exist to avoid creating multiple birbs.
            birdImg = createSvgElement(svg.namespaceURI, "image", {
            href: "assets/birb.png",
            width: `${Birb.WIDTH}`,
            height: `${Birb.HEIGHT}`,
        });
        svg.appendChild(birdImg);
    }
            //TC:Update the 'x' and 'y' coordinates of the birb.
        birdImg.setAttribute("x", `${Viewport.CANVAS_WIDTH * 0.3 - Birb.WIDTH / 2}`);
        birdImg.setAttribute("y", `${s.birb.pos - Birb.HEIGHT / 2}`); 

        // Draw a static pipe as a demonstration
        const pipeGapY = 200; // vertical center of the gap
        const pipeGapHeight = 100;

        // Top pipe
        const pipeTop = createSvgElement(svg.namespaceURI, "rect", {
            x: "150",
            y: "0",
            width: `${Constants.PIPE_WIDTH}`,
            height: `${pipeGapY - pipeGapHeight / 2}`,
            fill: "green",
        });

        // Bottom pipe
        const pipeBottom = createSvgElement(svg.namespaceURI, "rect", {
            x: "150",
            y: `${pipeGapY + pipeGapHeight / 2}`,
            width: `${Constants.PIPE_WIDTH}`,
            height: `${Viewport.CANVAS_HEIGHT - (pipeGapY + pipeGapHeight / 2)}`,
            fill: "green",
        });

        svg.appendChild(pipeTop);
        svg.appendChild(pipeBottom);
    };
};

export const state$ = (csvContents: string): Observable<State> => {
    /** User input */

    const key$ = fromEvent<KeyboardEvent>(document, "keypress");
    const fromKey = (keyCode: Key) =>
        key$.pipe(filter(({ code }) => code === keyCode));

    const jump$ = fromKey("Space").pipe(  //TC: When the 'space' is pressed, the birb will jump.
        map(() => (s:State) => ({
            ...s,
            birb:{
                ...s.birb,
                vel:Constants.JUMP_VEL, //Change the velocity of the birb to achieve jump.
            }
        }))
    )

    /** Determines the rate of time steps */
    const tick$ = interval(Constants.TICK_RATE_MS).pipe(
        map(() => tick) //TC: Turn the 'interval' to the 'tick' function.
    );

    const stateUpdate$ = merge(jump$, tick$); //TC: Merge the 'jump' and 'tick'.

    //TC: Use 'scan' to accumulate the status of the birb changed by 'tick$' and 'jump$'.
    return stateUpdate$.pipe(scan((s: State, updateFn: (s: State) => State) => updateFn(s), initialState));
};

// The following simply runs your main function on window load.  Make sure to leave it in place.
// You should not need to change this, beware if you are.
if (typeof window !== "undefined") {
    const { protocol, hostname, port } = new URL(import.meta.url);
    const baseUrl = `${protocol}//${hostname}${port ? `:${port}` : ""}`;
    const csvUrl = `${baseUrl}/assets/map.csv`;

    // Get the file from URL
    const csv$ = fromFetch(csvUrl).pipe(
        switchMap(response => {
            if (response.ok) {
                return response.text();
            } else {
                throw new Error(`Fetch error: ${response.status}`);
            }
        }),
        catchError(err => {
            console.error("Error fetching the CSV file:", err);
            throw err;
        }),
    );

    // Observable: wait for first user click
    const click$ = fromEvent(document.body, "mousedown").pipe(take(1));

    csv$.pipe(
        switchMap(contents =>
            // On click - start the game
            click$.pipe(switchMap(() => state$(contents))),
        ),
    ).subscribe(render());
}
