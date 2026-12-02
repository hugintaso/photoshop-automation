#target photoshop
/* Builds a new two-slot demo template from a supplied image. */
(function () {
    var doc = null;
    try {
        var image = File.openDialog('Select the supplied samples/square.png');
        if (!image) return;
        var output = File.saveDialog('Save a new demo template PSD');
        if (!output) return;
        if (!/\.psd$/i.test(output.name) || output.exists) throw new Error('Choose a new .psd filename.');
        doc = app.documents.add(UnitValue(1400,'px'),UnitValue(1050,'px'),72,'Catalog demo',NewDocumentMode.RGB,DocumentFill.WHITE);
        var fields = ['number','title','subtitle','price','time'];
        for (var i = 0; i < 2; i++) {
            var suffix = '_0' + (i+1), x = 90 + 690*i;
            var place = new ActionDescriptor();
            place.putPath(charIDToTypeID('null'), image);
            executeAction(charIDToTypeID('Plc '), place, DialogModes.NO);
            var layer = doc.activeLayer;
            layer.name = 'image' + suffix;
            var b = layer.bounds, w = b[2].as('px') - b[0].as('px');
            layer.resize(38000/w,38000/w,AnchorPosition.MIDDLECENTER);
            b = layer.bounds;
            layer.translate(UnitValue(x-b[0].as('px'),'px'),UnitValue(65-b[1].as('px'),'px'));
            for (var k = 0; k < fields.length; k++) {
                var label = doc.artLayers.add();
                label.kind = LayerKind.TEXT;
                label.name = fields[k] + suffix;
                label.textItem.position = [UnitValue(x,'px'), UnitValue(705+55*k,'px')];
                label.textItem.size = UnitValue(29,'pt');
                label.textItem.contents = fields[k];
            }
        }
        if (output.exists) throw new Error('Output already exists.');
        doc.saveAs(output,new PhotoshopSaveOptions(),true,Extension.LOWERCASE);
        alert('Demo template saved. Open that PSD before loading the sample page CSV.');
    } catch (e) { alert('Template not completed: ' + e.message); }
    finally { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); }
}());
