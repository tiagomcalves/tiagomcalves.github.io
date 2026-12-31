canvas.width = 600;
canvas.height = 400;

const FPS           = 30;
const dt            = 1/FPS;
const BACKGROUND    = "#1d1e20"
const ctx           = canvas.getContext("2d");

ctx.font = "bold 30px Verdana";
const bounds = ctx.measureText("Happy new year!");

const gradientVariants = [
    function(x,y) {
        gradient = ctx.createLinearGradient( x - bounds.actualBoundingBoxLeft,
                                            y - bounds.actualBoundingBoxAscent,
                                            x + bounds.actualBoundingBoxRight,
                                            y + bounds.actualBoundingBoxDescent);
        textScroll.mid_gradient += 4 * dt;
        let mid = (Math.sin(textScroll.mid_gradient))/4;
        gradient.addColorStop(0.0, "magenta");
        gradient.addColorStop((0.5 + mid), "blue");
        gradient.addColorStop(1.0, "red");
        return gradient;
    },
    function(x,y) {        
        gradient = ctx.createLinearGradient( x - bounds.actualBoundingBoxLeft,
                                             y - bounds.actualBoundingBoxAscent,
                                             x + bounds.actualBoundingBoxRight,
                                             y + bounds.actualBoundingBoxDescent);

        textScroll.mid_gradient += 0.5 * dt;
        let mid = textScroll.mid_gradient % 1;

        let magenta = (0.25 + mid) % 1.0;
        let blue    = (0.50 + mid) % 1.0;
        let red     = (0.75 + mid) % 1.0;
            
        if(magenta > 0.05 && magenta < 0.95) gradient.addColorStop((0.25 + mid) % 1.0, "magenta");
        if(blue    > 0.05 && blue    < 0.95) gradient.addColorStop((0.50 + mid) % 1.0, "blue");
        if(red     > 0.05 && red     < 0.95) gradient.addColorStop((0.75 + mid) % 1.0, "red");

        return gradient;
    },
    function(x,y) {        
        gradient = ctx.createLinearGradient( x - bounds.actualBoundingBoxLeft,
                                             y - bounds.actualBoundingBoxAscent,
                                             x + bounds.actualBoundingBoxRight,
                                             y + bounds.actualBoundingBoxDescent);
                                             
        textScroll.mid_gradient += 0.5 * dt;
        let mid = textScroll.mid_gradient % 1;
        
        gradient.addColorStop(1 - ((0.25 + mid) % 1.0), "magenta");
        gradient.addColorStop(1 - ((0.50 + mid) % 1.0), "green");
        gradient.addColorStop(1 - ((0.75 + mid) % 1.0), "yellow");
        return gradient;
    }
];

const getGrandient = gradientVariants[Math.floor(Math.random() * gradientVariants.length)];

const textScroll = {
    width_direction:  true,
    height_direction: true,
    x: 10,
    y: canvas.height/2,
    mid_gradient: 0
}

function moveText(units)
{
    if(textScroll.width)
    {
        let right = textScroll.x + bounds.actualBoundingBoxRight;

        if( right + units > canvas.width )
        {
            textScroll.width = false;
            textScroll.x -= units;
        }
        else
        {
            textScroll.x += units;
        }
    }
    else
    {
        let left  = textScroll.x - bounds.actualBoundingBoxLeft;

        if( left - units < 0 )
        {
            textScroll.width = true;
            textScroll.x += units;
        }
        else
        {
            textScroll.x -= units;
        }
    }

    if(textScroll.height)
    {
        let down  = textScroll.y + bounds.actualBoundingBoxDescent;

        if( down + units > canvas.height )
        {
            textScroll.height = false;
            textScroll.y -= units;
        }
        else
        {
            textScroll.y += units;
        }
    }
    else
    {
        let up    = textScroll.y - bounds.actualBoundingBoxAscent;

        if( up - units < 0 )
        {
            textScroll.height = true;
            textScroll.y += units;
        }
        else
        {
            textScroll.y -= units;
        }
    }
}

function drawText(x,y)
{
    ctx.strokeStyle = getGrandient(x,y);
    ctx.font = "bold 30px Verdana";
    ctx.strokeText("Happy new year!", x, y);
}

function clear() {
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function frame(){
    clear();
    moveText(3);
    drawText(textScroll.x,textScroll.y);
}

setInterval(frame, 1000/FPS);