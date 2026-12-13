/**
 * The Mieo's modules in Arena mode: DHT11, 1602 LCD, OLED and MPU6050.
 *
 * In Upload mode these modules are device extensions that write MicroPython
 * into main.py. In Arena mode the board follows the blocks live, so these
 * run the same board libraries (dhtsensor.py, lcd.py, oled.py, mpu6050.py,
 * which every upload copies to the board) one call at a time through the
 * Mieo's REPL -- the same queue as the board's own blocks.
 *
 * Only the blocks a beginner needs: no set-up block (each module starts the
 * first time a block uses it), and the OLED shows text straight away rather
 * than waiting for a refresh. Their words and colours follow the Upload-mode
 * extensions'.
 */
const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const Cast = require('../../util/cast');
const formatMessage = require('format-message');

/**
 * A MicroPython string literal. JSON's string syntax is a subset of
 * Python's, and it escapes quotes, backslashes and line breaks.
 * @param {*} value - any block input.
 * @returns {string} - the literal.
 */
const pyString = value => JSON.stringify(Cast.toString(value));

/**
 * A whole number for a MicroPython call, within limits.
 * @param {*} value - any block input.
 * @param {number} min - the smallest allowed.
 * @param {number} max - the largest allowed.
 * @returns {number} - the number.
 */
const whole = (value, min, max) => Math.min(max, Math.max(min, Math.round(Cast.toNumber(value))));

/**
 * The board's reply as a number: what the board printed for repr() of a
 * reading, or 0 for no reading (null) or a failed sensor ("nan").
 * @param {?string} text - the reply.
 * @returns {number} - the number.
 */
const asNumber = text => {
    const n = Number(String(text).trim());
    return isFinite(n) ? n : 0;
};

/**
 * An icon as a data URI: white lines for the blocks, the colour for the menu.
 * @param {string} paths - SVG shapes in a 40-unit view box.
 * @param {string} colour - the stroke colour.
 * @returns {string} - the data URI.
 */
const iconURI = (paths, colour) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">' +
    `<g fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">` +
    `${paths}</g></svg>`)}`;

const ICONS = {
    // A thermometer and a drop.
    dht: '<path d="M14 24V8a4 4 0 0 1 8 0v16a7 7 0 1 1-8 0z"/><path d="M18 14v14"/>' +
        '<path d="M31 18c-2.5 3.5-4 5.8-4 7.5a4 4 0 0 0 8 0c0-1.7-1.5-4-4-7.5z"/>',
    // A two-line character display.
    lcd: '<rect x="4" y="10" width="32" height="20" rx="2"/><path d="M9 17h14M9 23h20"/>',
    // A small screen with a line of text.
    oled: '<rect x="5" y="8" width="30" height="22" rx="2"/><path d="M10 15h12M10 21h18M16 34h8"/>',
    // A chip with arrows for the axes.
    mpu6050: '<rect x="13" y="13" width="14" height="14" rx="2"/><path d="M20 13V4M17 7l3-3 3 3"/>' +
        '<path d="M27 20h9M33 17l3 3-3 3"/><path d="M13 27l-7 7M6 29v5h5"/>'
};

/**
 * The pins a DHT11's data wire can use: the ones that can also drive the line
 * (A1 is input only). D1 and D2 last, as they are the I2C pair the displays
 * and the MPU6050 use.
 */
const DHT_PINS = [['D3', 'D3'], ['SL', 'S1'], ['SR', 'S2'], ['A2', 'A2'], ['A3', 'A3'], ['D1', 'D1'], ['D2', 'D2']];

/**
 * What the four extensions share: the board they run on.
 */
class MieoModule {
    constructor (runtime) {
        this.runtime = runtime;
    }

    /**
     * The Mieo device, which owns the REPL. Null before a Mieo was chosen.
     * @returns {?object} - the device.
     */
    get board () {
        return this.runtime.mieoBoard || null;
    }

    /**
     * Run a statement on the board.
     * @param {string} statement - the MicroPython.
     * @returns {Promise|undefined} - resolves when the board has run it.
     */
    run (statement) {
        if (!this.board || !this.runtime.isRealtimeMode()) return;
        return this.board.liveRun(statement);
    }

    /**
     * Read a number from the board.
     * @param {string} expression - a MicroPython expression.
     * @returns {Promise<number>|number} - the number, 0 if it failed.
     */
    readNumber (expression) {
        if (!this.board || !this.runtime.isRealtimeMode()) return 0;
        return this.board.liveRead(expression).then(asNumber);
    }

    /**
     * The category's fields, for getInfo.
     * @param {string} id - the extension id.
     * @param {string} name - the category name.
     * @param {string} icon - a key of ICONS.
     * @param {string[]} colours - the three block colours.
     * @returns {object} - id, name, icons and colours.
     */
    static category (id, name, icon, colours) {
        return {
            id,
            name,
            blockIconURI: iconURI(ICONS[icon], '#FFFFFF'),
            menuIconURI: iconURI(ICONS[icon], colours[1]),
            color1: colours[0],
            color2: colours[1],
            color3: colours[2]
        };
    }
}

class MieoDht extends MieoModule {
    get EXTENSION_ID () {
        return 'mieoDht';
    }

    getInfo () {
        return [Object.assign(MieoModule.category('mieoDht', formatMessage({
            id: 'mieoDht.categoryName',
            default: 'DHT11',
            description: 'Arena-mode category of the DHT11 temperature and humidity sensor'
        }), 'dht', ['#42CCFF', '#00BFFF', '#0099CC']), {
            blocks: [
                {
                    opcode: 'temperature',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mieoDht.temperature',
                        default: 'DHT11 at [PIN] temperature [UNIT]',
                        description: 'DHT11 reading on a pin, in Celsius or Fahrenheit'
                    }),
                    arguments: {
                        PIN: {type: ArgumentType.STRING, menu: 'pin', defaultValue: 'D3'},
                        UNIT: {type: ArgumentType.STRING, menu: 'unit', defaultValue: 'C'}
                    }
                },
                {
                    opcode: 'humidity',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mieoDht.humidity',
                        default: 'DHT11 at [PIN] humidity (%)',
                        description: 'DHT11 humidity reading on a pin'
                    }),
                    arguments: {
                        PIN: {type: ArgumentType.STRING, menu: 'pin', defaultValue: 'D3'}
                    }
                }
            ],
            menus: {
                pin: {items: DHT_PINS.map(([text, value]) => ({text, value}))},
                unit: {items: [{text: '°C', value: 'C'}, {text: '°F', value: 'F'}]}
            }
        })];
    }

    /**
     * A reading, starting the sensor on that pin the first time.
     * @param {string} pin - the pin, like 'D3'.
     * @param {string} call - what to read, like 'temperature(p, False)'.
     * @returns {Promise<number>|number} - the reading.
     */
    read (pin, call) {
        const name = DHT_PINS.some(([, value]) => value === pin) ? pin : 'D3';
        return this.readNumber(`(lambda d, p: (d._dhts.get(p) or d.init(p, p, "11"), d.${call})[1])` +
            `(__import__("dhtsensor"), ${pyString(name)})`);
    }

    temperature (args) {
        return this.read(args.PIN, `temperature(p, ${args.UNIT === 'F' ? 'True' : 'False'})`);
    }

    humidity (args) {
        return this.read(args.PIN, 'humidity(p)');
    }
}

class MieoLcd extends MieoModule {
    get EXTENSION_ID () {
        return 'mieoLcd';
    }

    getInfo () {
        return [Object.assign(MieoModule.category('mieoLcd', formatMessage({
            id: 'mieoLcd.categoryName',
            default: '1602 LCD',
            description: 'Arena-mode category of the 1602 LCD'
        }), 'lcd', ['#BBBB00', '#888800', '#777700']), {
            blocks: [
                {
                    opcode: 'show',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mieoLcd.show',
                        default: 'LCD show [TEXT] at column [COL] row [ROW]',
                        description: 'write text on the 1602 LCD from a place; columns 0-15, rows 0-1'
                    }),
                    arguments: {
                        TEXT: {type: ArgumentType.STRING, defaultValue: 'Hello Mieo'},
                        COL: {type: ArgumentType.NUMBER, defaultValue: 0},
                        ROW: {type: ArgumentType.STRING, menu: 'row', defaultValue: '0'}
                    }
                },
                {
                    opcode: 'clear',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mieoLcd.clear',
                        default: 'clear LCD',
                        description: 'blank the 1602 LCD'
                    })
                },
                {
                    opcode: 'backlight',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mieoLcd.backlight',
                        default: 'set LCD back light [STATE]',
                        description: 'turn the 1602 LCD back light on or off'
                    }),
                    arguments: {
                        STATE: {type: ArgumentType.STRING, menu: 'state', defaultValue: 'on'}
                    }
                }
            ],
            menus: {
                row: {items: ['0', '1']},
                state: {items: [{text: 'on', value: 'on'}, {text: 'off', value: 'off'}]}
            }
        })];
    }

    /**
     * Run some calls on the LCD, starting it the first time.
     * @param {string} calls - calls on l, the lcd module, separated by commas.
     * @returns {Promise|undefined} - resolves when done.
     */
    lcd (calls) {
        return this.run(`(lambda l: (l._lcd or l.init(), ${calls}))(__import__("lcd"))`);
    }

    show (args) {
        return this.lcd(`l.set_cursor(${whole(args.COL, 0, 15)}, ${whole(args.ROW, 0, 1)}), ` +
            `l.print(${pyString(args.TEXT)})`);
    }

    clear () {
        return this.lcd('l.clear()');
    }

    backlight (args) {
        return this.lcd(`l.backlight(${args.STATE === 'off' ? 'False' : 'True'})`);
    }
}

class MieoOled extends MieoModule {
    get EXTENSION_ID () {
        return 'mieoOled';
    }

    getInfo () {
        return [Object.assign(MieoModule.category('mieoOled', formatMessage({
            id: 'mieoOled.categoryName',
            default: 'OLED',
            description: 'Arena-mode category of the OLED display'
        }), 'oled', ['#C0C0C0', '#A9A9A9', '#909090']), {
            blocks: [
                {
                    opcode: 'write',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mieoOled.write',
                        default: 'OLED write [TEXT] at x: [X] y: [Y] size [SIZE]',
                        description: 'write text on the 128x64 OLED at a point, small, medium or big'
                    }),
                    arguments: {
                        TEXT: {type: ArgumentType.STRING, defaultValue: 'Hello Mieo'},
                        X: {type: ArgumentType.NUMBER, defaultValue: 0},
                        Y: {type: ArgumentType.NUMBER, defaultValue: 0},
                        SIZE: {type: ArgumentType.STRING, menu: 'size', defaultValue: '1'}
                    }
                },
                {
                    opcode: 'clear',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'mieoOled.clear',
                        default: 'clear OLED',
                        description: 'blank the OLED'
                    })
                }
            ],
            menus: {
                size: {items: [{text: 'small', value: '1'}, {text: 'medium', value: '2'}, {text: 'big', value: '3'}]}
            }
        })];
    }

    /**
     * Run some calls on the OLED and show the result, starting it the first time.
     * @param {string} calls - calls on o, the oled module, separated by commas.
     * @returns {Promise|undefined} - resolves when done.
     */
    oled (calls) {
        return this.run(`(lambda o: (o._oled or o.init(), ${calls}, o.show()))(__import__("oled"))`);
    }

    write (args) {
        // Black behind the letters, so writing over old text replaces it.
        return this.oled(`o.text_style(${whole(args.SIZE, 1, 3)}, o.WHITE, o.BLACK), ` +
            `o.set_cursor(${whole(args.X, 0, 127)}, ${whole(args.Y, 0, 63)}), ` +
            `o.print(${pyString(args.TEXT)}, False)`);
    }

    clear () {
        return this.oled('o.clear()');
    }
}

class MieoMpu6050 extends MieoModule {
    get EXTENSION_ID () {
        return 'mieoMpu6050';
    }

    getInfo () {
        return [Object.assign(MieoModule.category('mieoMpu6050', formatMessage({
            id: 'mieoMpu6050.categoryName',
            default: 'MPU6050',
            description: 'Arena-mode category of the MPU6050 motion sensor'
        }), 'mpu6050', ['#0066CC', '#005AB5', '#004C99']), {
            blocks: [
                {
                    opcode: 'acceleration',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mieoMpu6050.acceleration',
                        default: 'MPU6050 [AXIS] axis acceleration (m/s²)',
                        description: 'MPU6050 acceleration along an axis'
                    }),
                    arguments: {
                        AXIS: {type: ArgumentType.STRING, menu: 'axis', defaultValue: 'x'}
                    }
                },
                {
                    opcode: 'rotation',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'mieoMpu6050.rotation',
                        default: 'MPU6050 [AXIS] axis rotation (rad/s)',
                        description: 'MPU6050 turning speed about an axis'
                    }),
                    arguments: {
                        AXIS: {type: ArgumentType.STRING, menu: 'axis', defaultValue: 'x'}
                    }
                }
            ],
            menus: {
                axis: {items: ['x', 'y', 'z']}
            }
        })];
    }

    /**
     * A fresh reading along an axis, starting the sensor the first time.
     * @param {string} what - 'acceleration' or 'gyro'.
     * @param {string} axis - 'x', 'y' or 'z'.
     * @returns {Promise<number>|number} - the reading, to 2 decimals.
     */
    read (what, axis) {
        const name = ['x', 'y', 'z'].includes(axis) ? axis : 'x';
        return this.readNumber(`(lambda m: (m._mpu or m.init(), m.read(), round(m.${what}("${name}"), 2))[2])` +
            '(__import__("mpu6050"))');
    }

    acceleration (args) {
        return this.read('acceleration', args.AXIS);
    }

    rotation (args) {
        return this.read('gyro', args.AXIS);
    }
}

module.exports = {MieoDht, MieoLcd, MieoOled, MieoMpu6050};
