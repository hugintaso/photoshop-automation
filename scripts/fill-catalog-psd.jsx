#target photoshop
#include "catalog-helpers.jsxinc"
/* The template stays open and unmodified; all writes go to the duplicate. */
(function () {
    var doc = null, previous = null;
    try {
        if (!app.documents.length) throw new Error('Open a template PSD first.');
        previous = app.activeDocument;
        var csv = File.openDialog('Select a page CSV');
        if (!csv) return;
        var mode = prompt('Which layers? all, text, images', 'all');
        if (mode === null) return;
        if (!/^(all|text|images)$/.test(mode)) throw new Error('Choose all, text or images.');
        var useImages = mode !== 'text', useText = mode !== 'images', images = null;
        if (useImages) {
            images = Folder.selectDialog('Select the page image folder');
            if (!images) return;
        }
        var output = File.saveDialog('Save generated catalog as a new PSD');
        if (!output) return;
        if (!/\.psd$/i.test(output.name) || output.exists) throw new Error('Choose a new .psd filename.');
        var width = 0;
        if (useImages) {
            var raw = prompt('Target image width in pixels', '');
            if (raw === null) return;
            if (!/^[1-9][0-9]{0,3}$/.test(raw)) throw new Error('Enter a whole number from 1 to 9999.');
            width = Number(raw);
        }
        var rows = catalogLayout(catalogParseCsv(catalogRead(csv)));
        var fields = ['number','title','subtitle','price','time'];
        doc = previous.duplicate();
        var jobs = [];
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i], suffix = '_' + (r.slot < 10 ? '0' : '') + r.slot;
            var src = null, layer = null, labels = [];
            if (useImages) {
                src = new File(images.absoluteURI + '/' + r.image);
                if (!src.exists || src.alias) throw new Error('Missing image for slot ' + r.slot);
                layer = doc.artLayers.getByName('image' + suffix);
                if (layer.kind !== LayerKind.SMARTOBJECT) throw new Error('Image layer must be a smart object for slot ' + r.slot);
            }
            for (var j = 0; useText && j < fields.length; j++) {
                var label = doc.artLayers.getByName(fields[j] + suffix);
                if (label.kind !== LayerKind.TEXT) throw new Error('Expected a text layer: ' + label.name);
                labels.push(label);
            }
            jobs.push({row:r,src:src,layer:layer,labels:labels});
        }
        for (var k = 0; k < jobs.length; k++) {
            var job = jobs[k];
            for (var f = 0; useText && f < fields.length; f++) job.labels[f].textItem.contents = job.row[fields[f]];
            if (!useImages) continue;
            doc.activeLayer = job.layer;
            var before = job.layer.bounds;
            var cx = (before[0].as('px') + before[2].as('px')) / 2;
            var cy = (before[1].as('px') + before[3].as('px')) / 2;
            var desc = new ActionDescriptor();
            desc.putPath(charIDToTypeID('null'), job.src);
            executeAction(stringIDToTypeID('placedLayerReplaceContents'), desc, DialogModes.NO);
            var bounds = job.layer.bounds, w = bounds[2].as('px') - bounds[0].as('px');
            if (w <= 0) throw new Error('Empty image layer for slot ' + job.row.slot);
            job.layer.resize(100 * width / w, 100 * width / w, AnchorPosition.MIDDLECENTER);
            bounds = job.layer.bounds;
            job.layer.translate(
                UnitValue(cx - (bounds[0].as('px') + bounds[2].as('px')) / 2, 'px'),
                UnitValue(cy - (bounds[1].as('px') + bounds[3].as('px')) / 2, 'px'));
        }
        if (output.exists) throw new Error('Output already exists.');
        doc.saveAs(output, new PhotoshopSaveOptions(), true, Extension.LOWERCASE);
        alert('Saved ' + jobs.length + ' catalog slots.');
    } catch (e) { alert('PSD was not completed: ' + e.message); }
    finally { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); }
}());
