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
    takeWhile,
    repeat,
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
    PIPE_WIDTH: 30,
    TICK_RATE_MS: 10, // Might need to change this!  //TC:Change to 10 millseconds to make the game fluently.
    GRAVITY: 0.1, //TC:The acceleration due to gravity causes the birb to fall at an accelerated pace.
    JUMP_VEL: -2, //TC:Increase the upward speed when jumping
    PIPE_VEL: 2, //TC: The horizontal moving speed of the pipeline.
    ACCELERATED_PIPE: 2,
} as const;

// User input

type Key = "Space" | "KeyR" | "Digit1" | "Digit2" | "KeyF";

// State processing

type BirbState = Readonly<{
    pos:number,  //TC: The position of the birb.
    vel:number,  //TC: The velocity of the birb.
}>;

type GhostState = Readonly<{
    history: BirbState[]; //TC: Record the status of the birb in each game.
    gameIndex: number; //TC: Mark which round of the game it is.
    currentTick: number; //TC: Record which tick the ghost birb plays back to.
}>

type PipeState = Readonly<{  //TC: Used to represent the state of the pipeline during the game.
    x: number, //TC: Horizontal position of the pipe.
    gap_y: number, //TC: The vertical gap position of the pipe.
    gap_height: number, //TC: The height of the pipe's gap.
}>; 

type PipeCSV = Readonly<{ //TC: Used to represent the pipe status obtained from map.csv
    gap_y: number, 
    gap_height: number, 
    time: number,
}>;

type State = Readonly<{
    gameEnd: boolean;
    birb: BirbState; //TC: The state of the birb is added into the game.
    ghost: GhostState[]; //TC : The states of the ghost.
    pipes: PipeState[]; //TC: The state of pipes.
    time: number; //TC: During the game time, the pipeline will be generated at the corresponding time.
    pipeIndex: number; //TC: The index of the next pipeline to be generated.
    lives: number; //TC: The health points of the birb.
    score: number; //TC: Game score.
    isPaused: boolean;
    isAccelerated: boolean;
}>;

const getMap = (csv: string): PipeCSV[] => { //TC: This function will be used to accept the data from map.csv and convert its format into a usable array.
    const [header, ...rows] = csv.split('\n').map(row => row.split(',')); //TC: Skipped the header.
    return rows.map(row => ({
        gap_y: +row[0],
        gap_height: +row[1],
        time: +row[2],
    }));
};

const CreateInitialState = (ghostHistories: BirbState[][]): State => ({
    gameEnd: false,
    birb: {
        pos: Viewport.CANVAS_HEIGHT / 2,  //TC:The bird is at the center of the canvas.
        vel: 0, //TC: At the beginning, the velocity is 0.
    },
    ghost: ghostHistories.map((history, index) => ({
        history: history,
        gameIndex: index,
        currentTick: 0, //TC: Start playing from tick 0.
    })),
    pipes: [], //TC: At the beginning, the pipe list is empty.
    time: 0, //TC: At the beginning of the game time is of course 0.
    pipeIndex: 0, //TC: At the beginning of the game time is of course 0.
    lives: 3, //TC: The initial health points is 3.
    score: 0, //TC: At the beginning of the game time is of course 0.
    isPaused: false,
    isAccelerated: false,
});

//TC: Generate a random number within the range by setting the maximum and minimum values.
const randRange = (min: number, max: number): number => Math.random() * (max - min) + min;

const checkHit = (s: State): {type: 'top' | 'bottom', y: number} | null => {
    const { birb, pipes } = s;
    const birdY = birb.pos - Birb.HEIGHT / 2;
    const birdX = Viewport.CANVAS_WIDTH * 0.3 - Birb.WIDTH / 2;

    if (birdY <= 0){
        return{type:'top', y: 0}; //TC: Hit the top.
    }
    if (birdY + Birb.HEIGHT >= Viewport.CANVAS_HEIGHT){
        return{type:'bottom', y: Viewport.CANVAS_HEIGHT}; //TC: Hit the bottom.
    }

    const hittingPipe = pipes.find(p => {
        const pipeLeft = p.x;
        const pipeRight = p.x + Constants.PIPE_WIDTH;
        const gapTop = p.gap_y - p.gap_height / 2;
        const gapBottom = p.gap_y + p.gap_height / 2;

        //TC: The horizontal position of the birb should be between the left and right boundaries of the pipe
        const hitX = birdX + Birb.WIDTH > pipeLeft && birdX < pipeRight; 
        //TC: The vertical position of the birb is either higher than the upper half of the pipe or lower than the lower half.
        const hitY = birdY < gapTop || birdY + Birb.HEIGHT > gapBottom;
        return hitX && hitY;
    });

    if(hittingPipe){
        const hittingBirbY = birb.pos;
        //TC:If the birb's vertical position is higher than the upper half of the pipe, it has hit the upper half of the pipe, and vice versa.
        if(hittingBirbY < hittingPipe.gap_y){
            return {type:'top', y: birb.pos}; 
        }else{
            return {type:'bottom', y: birb.pos};
        }
    }

    return null;
}
/**
 * Updates the state by proceeding with one time step.
 *
 * @param s Current state
 * @returns Updated state
 */
const tick = (s: State, allPipes: PipeCSV[]):State => {
    if(s.gameEnd || s.isPaused){
        return s; //TC: If the game has ended or paused, the status will no longer be updated.
    }
    
    let newVel = s.birb.vel + Constants.GRAVITY; //TC:Because of gravity, the downward speed of the birb will keep increasing.
    const newPos = s.birb.pos + newVel; //TC:The position of the birb will change due to the velocity.
    let newLives = s.lives;
    let newScore = s.score;

    const currentPipeVel = s.isAccelerated 
    ? Constants.PIPE_VEL * Constants.ACCELERATED_PIPE
    : Constants.PIPE_VEL;

    const movePipe = s.pipes
          .map(p => ({ ...p, x: p.x - currentPipeVel})) //TC: Subtract the speed of the pipe's movement from the horizontal coordinate, move to the left.
          .filter(p => p.x + Constants.PIPE_WIDTH > 0); //TC: Only keep the pipes located on the right side of the left boundary.

    s.pipes.forEach(p => {
        //TC: In the previous frame, the right boundary of the pipe was still on the right side of the bird,
        if(p.x + Constants.PIPE_WIDTH + currentPipeVel >= Viewport.CANVAS_WIDTH * 0.3 - Birb.WIDTH / 2 &&
        //TC: but in the current frame, the right boundary of the pipe has moved to the left side of the bird.
           p.x + Constants.PIPE_WIDTH < Viewport.CANVAS_WIDTH * 0.3 - Birb.WIDTH / 2
        ){
            newScore++; //TC: Only then can the bird be considered to have crossed the pipe.
        }
    });

    const hitting = checkHit({...s, birb:{pos: newPos, vel: newVel,}});
    if (hitting){
        newLives--;
        if(hitting.type === 'top'){  //TC: Hit the top, rebound downward, and vice versa.
            newVel = randRange(6, 7);
        }else{
            newVel = randRange(-7, -6);
        }
    }

    //TC: Pipes can only be generated when the game time and the pipe generation time are the same.
    const nextPipe = allPipes[s.pipeIndex];
    let newPipes = movePipe;
    let nextPipeIndex = s.pipeIndex;
    //TC: Add a pipeline only when the next pipe exists and the game time is greater than or equal to the generation time of the next pipe.
    if (nextPipe && s.time >= nextPipe.time) {
        newPipes = [...movePipe,{
            x: Viewport.CANVAS_WIDTH,//TC: The initial horizontal position is the right boundary of the screen.
            gap_y: nextPipe.gap_y * Viewport.CANVAS_HEIGHT, //TC: Convert the vertical position of the pipe gap into pixel values.
            gap_height: nextPipe.gap_height * Viewport.CANVAS_HEIGHT, //TC: Same as 'gap_y'.
        }]
        nextPipeIndex++;
    }

    const crossAllPipes = s.score >= allPipes.length;
    const gameEnded = newLives <= 0 || crossAllPipes;

    const updatedGhost = s.ghost.map(ghost => ({
        ...ghost,
        currentTick: ghost.currentTick + 1 //TC: Advance the playback progress of the ghost by one tick.
    }));
    return{
        ...s, //TC:Copy all attributes.
        //TC:Update the status of the birb, pipes, and time.
        birb:{
            pos:newPos,
            vel:newVel,
        },
        pipes: newPipes,
        time: s.time + (Constants.TICK_RATE_MS / 1000),  //TC: Update the game time in seconds.(1000ms = 1s)
        pipeIndex: nextPipeIndex, //TC: Update the next pipe index.
        lives: newLives, //TC: Update the HP.
        score: newScore,
        gameEnd: gameEnded,
        ghost: updatedGhost,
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
    let pipes: SVGElement;
    let ghostImg:SVGElement[] = [];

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

        //TC: Filter out the ghosts and their positions that should be displayed in the current tick from the state.
        const activeGhosts = s.ghost
            .filter(ghost => ghost.currentTick < ghost.history.length)
            .map(ghost => ({
                pos: ghost.history[ghost.currentTick].pos,
                gameIndex: ghost.gameIndex,
            }));

        const numGhosts = activeGhosts.length;

        //TC: If the number of ghosts increases, create a new <img> element, and vice versa.
        if (ghostImg.length < numGhosts) {
            for (let i = ghostImg.length; i < numGhosts; i++) {
                const img = createSvgElement(svg.namespaceURI, "image", {
                    href: "assets/birb.png",
                    width: `${Birb.WIDTH}`,
                    height: `${Birb.HEIGHT}`,
                    opacity:"0.5",
                });
                svg.appendChild(img);
                ghostImg.push(img);
            }
        }else if(ghostImg.length > numGhosts){
            for (let i = ghostImg.length - 1; i >= numGhosts; i--) {
                ghostImg[i].remove();
        }
        ghostImg.length = numGhosts;
    }
    activeGhosts.forEach((ghost, index) => {
        if (ghostImg[index]) {
            ghostImg[index].setAttribute("x", `${Viewport.CANVAS_WIDTH * 0.3 - Birb.WIDTH / 2}`);
            ghostImg[index].setAttribute("y", `${ghost.pos - Birb.HEIGHT / 2}`);
        }
    });

        if(!pipes){ //TC: If the pipes do not exist, create them.
            pipes = createSvgElement(svg.namespaceURI, "g", {});
            svg.appendChild(pipes);
        }
        while(pipes.firstChild){ //TC: Because the pipes need to be redrawn, the olds have to be removed.
            pipes.removeChild(pipes.firstChild);
        }

        s.pipes.forEach(p => {
            //TC: Draw the top pipe.
            const pipeTop = createSvgElement(svg.namespaceURI, "rect", {
                x: `${p.x}`,
                y: "0",
                width: `${Constants.PIPE_WIDTH}`,
                height: `${p.gap_y - p.gap_height / 2}`,
                fill: "green",
            });
            pipes.appendChild(pipeTop);

            //TC: Draw the bottom pipe.
            const pipeBottom = createSvgElement(svg.namespaceURI, "rect", {
                x: `${p.x}`,
                y: `${p.gap_y + p.gap_height / 2}`,
                width: `${Constants.PIPE_WIDTH}`,
                height: `${Viewport.CANVAS_HEIGHT - (p.gap_y + p.gap_height / 2)}`,
                fill: "green",
            });
            pipes.appendChild(pipeBottom);
        });

        livesText.textContent = `${s.lives}`;//TC: Display health points in the game.
        scoreText.textContent = `${s.score}`;//TC: Display game score.

        //TC: If the Game ends, display "Game Over".
        if(s.gameEnd){
            show(gameOver);
        }else{
            hide(gameOver);
        }
    };
};
export const state$ = (csvContents: string): Observable<State> => {
    /** User input */

    const allPipes = getMap(csvContents); //TC: Read the pipe data in map.csv
    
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

    const addLife$ = fromKey("Digit1").pipe(
        map(() => (s: State) => ({
            ...s,
            lives: s.lives + 1,
        }))
    );

    const pause$ = fromKey("Digit2").pipe(
        map(() => (s: State) => ({
            ...s,
            isPaused: !s.isPaused,
        }))
    );

    const accelerate$ = fromKey("KeyF").pipe(
        map(() => (s: State) => ({
            ...s,
            isAccelerated: !s.isAccelerated,
        }))
    );

    /** Determines the rate of time steps */
    const tick$ = interval(Constants.TICK_RATE_MS).pipe(
        map(() => (s:State) => tick(s, allPipes)) //TC: Turn the 'interval' to the 'tick' function.
    );

    const restartKey$ = fromKey('KeyR'); //TC: When the R key is pressed, an Observable is generated.

    let allGamesHistory: BirbState[][] = [];

    const gameRun$ = new Observable<State>(subscriber => {
        //TC: Create the initial state containing all ghosts using the latest global history.
        const initialState = CreateInitialState(allGamesHistory);

    const gameStream$ = merge(jump$, tick$, addLife$, pause$, accelerate$).pipe(
        scan((s: State, updateFn: (s: State) => State) => {return updateFn(s);}, initialState),
        takeWhile(s => !s.gameEnd, true)); //TC: Flow exists only when the game is not over.
                                           //'true' indicates that the last state is emitted before the end.

    //TC: Create a temporary array for "recording" the current round of the game.
    const history$: BirbState[] = [];
    gameStream$.subscribe({
        next: state => {
            subscriber.next(state);
            history$.push({
                pos: state.birb.pos,
                vel: state.birb.vel
            });
        },
        complete: () => {
            subscriber.complete();
            allGamesHistory.push(history$);
        }
    });
});
    
    return gameRun$.pipe(
        //TC: 'delay' indicates that it needs to wait for 'restartKey'$ to happen.
        repeat({delay:() => restartKey$})   //The 'gameStream' will repeat when 'restartKey$' happened.
    );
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
